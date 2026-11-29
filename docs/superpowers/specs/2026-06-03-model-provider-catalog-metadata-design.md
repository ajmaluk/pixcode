# Model Provider Catalog And Metadata Design

## Background

The current model supplier link has been divided into two layers of factual sources:

- Host `modelProviderService` Manage app side provider configuration, API Key, endpoint, catalog import and drop disk.
- PixCode Agent Server receives the host generated programr registry snapshot, and maintains the running state model directory, current model and reasoning/thought level.

Setup Page Supported From `models.dev` Imports the provider, custom provider, edits the id list of models and the basic field of provider. Chat box in PixCode Agent Under Path Prefer to angent returned `settings.model.available/current`, Host policy approval passed `workspace/updateProviderRegistry` HotSync to angent.

We're going to develop China now. LLM Catalog, drafter drag sorting and metadata is included in the official design when the single model is running. The design only describes app/host/agent The contract between registry and the realization of the boundary does not change the rules of the remote control chain.

## Objective

- Access `models_catalog_china_llm_pixcode_2026-06-03.json` As a temporary development-level datalog source, and as a follow-up CDN Downloads keep a clear migration point.
- Catalog data model adhesion `pixcode.model-providers.v1` JSON schema: Reservations `kind`,`endpoints.baseURL + paths`,`model.kinds`,`modalities` ♪ And reading catch, not disguised ♪ `models.dev`.
- Sorting of provider supports drag, sorting results last, and applying the UI also to the settings page provider navigation and chat box grouping order.
- Single model field from old `string[] + metadata map` Consisting into a model object array to avoid long-term double-write of old and new fields.
- Catalog imported model capability entry `ModelProviderConfig`And then... `convertModelProviderConfigToPixCodeProviderInput` Projection PixCode Protocol `PixCodeModelProviderInput.models[*]`.
- Keep desktops, local remote workspaces, mobile phones `/remote` shared-host Attachment's synchronous synonym is unchanged.

## Non-target

- Not achieved at this stage CDN Services, signature verification, incremental updating or offline cache policy.
- Do not group the provider drag and drag to change the provider source; Drag only changes the relative order of the display, not changes `source`, pre-identify or official Oouth identity.
- Do not expand single model editing to complete price, restricted flow, area, billing and multi-endpoint fallback management.
- # Don't let UI in # `session/send` Load provider/model metadata; Runs using only the applied workspace model datalog of angent server.
- v1 does not provide any access check JSON Editor. Researching Patch is first taken from the catalog or migration logic to avoid user writing arguments in UI that are correct in format but not available when running.

## Current constraints

- `models_catalog_china_llm_pixcode_2026-06-03.json` Follow `pixcode.model-providers.v1` schema. It's... `endpoints.paths` Key, runtime. `kind`:`anthropic`,`openai`,`openai-compatible`; Public JSON Can not open message SDK Internal name `openaiCompatible`.
- `endpoints.baseURL + endpoints.paths[kind]` Describes the requested address for this kind. Current app/agent Only individual protocols kind/baseURL, the import and projection must therefore be visiblely selected, and the other kind cannot be lost earlier in the unified catalog mode.
- `model.kinds` Expresss the interface format supported by a single model, and must be present in the program `endpoints.paths` Medium.`modalities` It's a model input/output capability source, UI `supportsImages` The parity value should be extrapolated from it.
- `reasoning.levels[level][kind]` is the requested parameter watch, not the end providerOptions, does not contain UI label, rank or enabled. The transition floor needs to be made public. JSON It's... `openai-compatible` Namespace Map to AI SDK Inside. `openaiCompatible`.
- Existing `ModelProviderConfig.models` Yes. `string[]`, however, if formally transitioned to the model object array at this stage, the old must be provided `model-providers.json` . Otherwise the upgrade user's program will be lost or not read because the schema doesn't match.
- Existing `sortModelProvidersForDisplay` You can reset the internal provider box, and the normal array order does not represent user sorting.
- PixCode Protocol already exists `PixCodeModelReasoningState`:
  - `enabled`
  - `levels: { value, label, description? }[]`
  - `defaultLevel?`
  - `providerOptionsByLevel?`

## Catalog Source Design

### Subce Layer

Add app side catalog source abstract, not Chinese LLM Catalog `models.dev` Original schema.

```ts
type ModelProviderCatalogSourceId = "models-dev" | "china-llm-pixcode-dev";

interface ModelProviderCatalogSource {
  id: ModelProviderCatalogSourceId;
  label: string;
  load(): Promise<ModelProviderCatalogFile>;
}
```

`models-dev` Continue from `https://models.dev/api.json` Fetches, but resolves it and converts it to a uniform file in app. `china-llm-pixcode-dev` From the warehouse root directory at the development stage. `models_catalog_china_llm_pixcode_2026-06-03.json` Read.

`catalogSourceId` Only indicates "from which catalog to import" and may not be used to group the product sources as provider. Provider `source` Still only expression `builtin`,`models-dev`,`custom`,`workspace` (a) The syntax of products; If subsequent sources of products are to be added, the logic of shared schema, protocol source schema and UI grouping must be formally expanded.

### Unified catalog model

Common internally catalog model directly to the public JSON Schema, avoid discarding fields at the source stage:

```ts
type ModelProviderKind = "anthropic" | "openai" | "openai-compatible";
type Modality = "text" | "image" | "video" | "audio" | "pdf";

interface ModelProviderCatalogFile {
  schemaVersion: "pixcode.model-providers.v1";
  providers: ModelProviderCatalogProvider[];
}

interface ModelProviderCatalogProvider {
  id: string;
  name: string;
  endpoints: {
    baseURL: string;
    paths: Partial<Record<ModelProviderKind, string>>;
  };
  defaultKind?: ModelProviderKind;
  models: ModelProviderCatalogModel[];
}

interface ModelProviderCatalogModel {
  id: string;
  name?: string;
  kinds: ModelProviderKind[];
  defaultKind?: ModelProviderKind;
  modelIdByKind?: Partial<Record<ModelProviderKind, string>>;
  modalities: {
    input: Modality[];
    output: Modality[];
  };
  contextWindow: number;
  maxOutputTokens?: number;
  reasoning?: ModelProviderReasoningSpec;
}

interface ModelProviderReasoningSpec {
  defaultLevel?: string;
  levels: Record<string, Partial<Record<ModelProviderKind, ProviderOptionsPatch>>>;
}

interface ProviderOptionsPatch {
  set?: Array<{ path: string[]; value: unknown }>;
  unset?: Array<{ path: string[] }>;
}
```

`models.dev` Aadapter converts old fields to this model:

- provider `api` Enter an endpoint of effictive kind.
- `attachment` / `modalities.input` Convert `modalities`, does not produce durable `supportsImages` field.
- `tool_call`,`structured_output` This one. `models.dev` A unique Boolean capability is only available as an option for import If the current unified schema does not have field loads, unrelated fields should not be inserted.
- Just... `supportsReasoning: true` But not yet. level/patch When detailed, generate no fakes; Such models only display "may support giving" on UI, without declaring optional options to an individual.

### Temporary local file and CDN Migration point

Development phase `china-llm-pixcode-dev` source read local JSON Documentation. The Loader of the source needs to focus on the future CDN URL Move points and record in the document:

- Current stage: Read local catalog files to facilitate rapid development and validation.
- CDN Phase: the same source id read adopted `ApiClient` Download JSON, keep the local development fallback.
- Switch CDN Do not change the unified catalog model, projecter configuration of the faller dish or anent registry projection.

## Provider Configure Design

### New Crash Structure

Do not add any more `modelMetadata` Map, no longer long maintenance `modelDisplayNames` / `modelSupportedFormats` Double. The new landing board structure places the model id and metadata in the same object:

```ts
interface ModelProviderStoreFile {
  schemaVersion: "pixcode.model-providers.v2";
  providers: ModelProviderConfig[];
}

interface ModelProviderConfig {
  id: string;
  name: string;
  enabled?: boolean;
  systemDisabledReason?: ModelProviderSystemDisabledReason;
  source?: ModelProviderSource;
  catalogSourceId?: ModelProviderCatalogSourceId;
  catalogProviderId?: string;
  apiKey: string;
  apiKeyRequired?: boolean;
  apiKeyUrl?: string;
  headers?: Record<string, string>;
  logoUrl?: string;
  endpoints: {
    baseURL: string;
    paths: Partial<Record<ModelProviderKind, string>>;
  };
  defaultKind?: ModelProviderKind;
  models: ModelProviderModelConfig[];
  providerMappings?: ProviderModelMappings;
  createdAt: number;
  updatedAt: number;
}

interface ModelProviderModelConfig extends ModelProviderCatalogModel {
  disabledReason?: string;
}
```

The reason for this is that the core fact of the new catalog is that it is already a model object. Keep it. `models: string[]` More than one Map to complement metadata will allow models to be renamed, deleted, sorted, imported and projective to maintain multiple indices simultaneously, with high complexity and easy availability of orphans.

### Automatic migration of old data

Need old `model-providers.json` is the automatic migration logic. The "relocation" here is not a long-term compatibility of old fields, but a single conversion to a new structure when reading old files, and atoms write back v2 when conversion is successful.

Read logic:

1. If the file is... `{ schemaVersion: "pixcode.model-providers.v2", providers: [...] }`, press the new schema to read.
2. If the file is an old version of the nudity array, press the old one. `modelProviderListSchema` Parsing, converting to v2.
3. If the parse fails, not overwrite the original file; Record warn and downgrade to an empty list or existing security fallback.
4. Keep backup before writing back v2, for example `model-providers.v1.backup.json`. Backup failure should not be blocked for reading, but must be recorded in warn.

The old provider to v2 conversion rules:

- `models: string[]` Convert to `models: ModelProviderModelConfig[]`, each model contains at least `id`,`name`,`kinds`,`modalities` And conservative. `contextWindow`.
- `modelDisplayNames[modelId]` Convert to Model `name`.
- `modelSupportedFormats[modelId]` Convert to Model `kinds`:
  - `anthropic` -> `anthropic`
  - `openai` -> `openai-compatible`
  - `responses` -> `openai`
  - `gemini` There's no corresponding at this time. `ModelProviderKind`, do not write when moving `kinds`; If there's only one model left... `gemini`, preserve provider but disable the model or tag `disabledReason`, avoid silent generation of unserviceable running time configurations.
- Old `apiFormat` Deciding on provider `defaultKind`:
  - `anthropic-messages` -> `anthropic`
  - `openai-chat-completions` -> `openai-compatible`
  - `openai-responses` -> `openai`
- Old `endpoints.anthropic` / `endpoints.openai` It's history. adapter-ready URL It can't be properly broken. `baseURL + path`. Place selected legacy endpoint as it is during migration `endpoints.baseURL`Counterpart. `paths[kind]` Sets an empty string and fixes the semantic by comment or test: an empty path for legacy baseURL Already contains the path required for an adapter.
- `providerMappings`,`enabled`,`systemDisabledReason`,`apiKey`,`headers`,`createdAt`,`updatedAt` Retain as received.

Without this migration, the upgraded new schema will treat old arrays as invalid files. Users already have provider, API Key, the model list and the switch state all risk loss.

## Provider Sort Design

### Status Attribution

The order of display is: UI/Set preferences without prejudice to the behavior of angent requests. It doesn't enter. `PixCodeModelProviderInput`, and do not trigger prioritization review.

Sort Endurance independent of programr runtime config:

```ts
interface ModelProviderDisplayOrderState {
  providerIds: string[];
  updatedAt: number;
}
```

Recommended by `modelProviderService` Provide an independent way to read and save the status, and the landing file is independent `model-providers.json`. This drag-and-truck sort doesn't trigger it wrongly. `onDidChangeProviderRegistry`, and won't let the remote agent recreate provider catalog due to the sequence changes.

### Sort Rules

Shows sorting functions to receive provider lists and optional user sorting:

1. Already `providerIds` in which the provider is displayed in that order.
2. Add but not present `providerIds` . Press the current box fallback to the end of the corresponding group.
3. Deleted provider 'id clears the next sorting when saving.
4. The grouping of sources of provider remains determined by the existing rules and drags and does not change the grouping identity.

The application points in the sequence must be clearly divided into two parts:

- Sets the page navigation: apply display order in each dragable group.
- Chat box model selector: returned by pressing angent first `settings.model.available` Builds a group of providers and regroups them by local display orders; The group model sequence is still used agent/catalog Order. This way, you don't need to go into registry, and you can influence the chat box display.

`buildProviderRegistrySnapshot` You can still follow the stable rules and sequence the program to ensure revisibility. Edit Display order Only `convertModelProviderConfigToPixCodeProviderInput`.....................................................................................................................

### Drag Interact

Use item already available `@dnd-kit`:

- Display left provider navigation `GripVertical` Drag the handle.
- Only real provider nodes can be dragged; `Add supplier`, loating nodes, group headings cannot be dragged.
- Pre-grouping, self-defined clustering, official clustering to maintain cluster boundaries. Drag across groups without changing processor source, v1 does not support moving across groups.
- Update local order and save after drag; Restores the previous order when saving failed and records warn through UI logger.
- Keyboard Accessibility Continue `@dnd-kit` Sortable Default attributes/listeners Drag buttons are internationalized aria-label And tooltip.

## Reasoning Design

### Data boundary

Only running facts are reserved for drop-downs and datalogs:

- `defaultLevel`
- `levels[level][kind].set`
- `levels[level][kind].unset`

Do not set the drive UI label, description, rank or `enabled`. UI display label by i18n according to level id, e. g. `off`,`enabled`,`high`,`max`; Unknown level shows the original value directly.

### Projection PixCode Protocol

`convertModelProviderConfigToPixCodeProviderInput` Construct Every `models[*]` \_Other Organiser

1. Select effective kind: `model.defaultKind ?? provider.defaultKind`.
2. Verify that effective kind exists `model.kinds` and `provider.endpoints.paths`. Disables the model or skips when it is not satisfied and records the warn.
3. Select a run-time model name: `model.modelIdByKind?.[effectiveKind] ?? model.id`.
4. From `modalities.input` Insulation `supportsImages`;`supportsTools`,`supportsJsonSchemaOutput` If support is needed, it should be supplemented as an independent schema field and cannot be assumed from unrelated fields.
5. Passage `contextWindow`,`maxOutputTokens`.
6. If it exists `reasoning.levels`, fetch the current effective kind of watch for each level and convert it to `providerOptionsByLevel[level]`:
   - `set` Press path to write a nested object.
   - `unset` Deletes the corresponding path when generating provider options, or uses the unified scheme to apply it before it is finally running.
   - Namespace Map As `anthropic -> anthropic`,`openai -> openai`,`openai-compatible -> openaiCompatible`.
7. Generate `PixCodeModelReasoningState.levels` Filling only `{ value, label }`, label by i18n/Local map generation.
8. `defaultLevel` Only if it exists in places; Otherwise use the first level.

If the model doesn't exist, generating, label-only Love, does not declare a choice.

### Set Page Edit

v1 provides only low-risk editing:

- Provider: Name, API Key, baseURL, kindpaths, default kind.
- Model: model id, display name, support kinds, default kind, motorities, context window, max output tokens.
- Reasoning: viewing datalog already places and allowing the enable/disable existing level; Select the first remaining level as default after deleting the current default level by applying the rule of integration.

v1 does not provide "any new request level" or "advanced" JSON Parameters editing. The reason is that resoning Patch is a running request parameter, not a display configuration; Without provider documents and test support, UI easily saves the optional but requested unusable level. If a custom watch is to be supported, it should be used as a separate high-level feature and re-use the catalog schema watch editor and connectivity test.

## Agent Registry Projection

`convertModelProviderConfigToPixCodeProviderInput` V2 projecter config needs to project to the current PixCode Protocol:

- provider `kind` Use effective kind.
- provider `baseURL` Use runtime after flaring effective kind baseURL. Empty path for legacy migration `baseURL` It's old. adapter-ready URL.
- `models[*].modelId` Use kind-aware Model name.
- `models[*].label` Use Models `name`.
- `models[*].contextWindow`,`maxOutputTokens`,`supportsImages` Passage/introducing from the model object.
- `models[*].reasoning` Converted with a Patch `PixCodeModelReasoningState`.
- `models[*].providerOptions.supportedFormats` (b) Discontinue to be the main source of facts; If the current agent still relies on it filtering format, it can be used at the projection stage by `model.kinds` Provisionally generated, followed by kind semantics.

Modify provider/model Runtime metadata triggers registry snapshot response, impacting the next turn. Change only display order does not trigger registry snapshot review.

## Long-range and multi-end borders

- Cell phone. `/remote` Passed still shared-host Attachment connects to an existing desktop window host, does not create a stand-alone projector runtime.
- Most processor registry snapshot is still sent from this machine to a remote workspace agent.
- `workspaceIdentity` Continues to use remote workspace protection identity isolation; Add a new display order to the app global preference, instead of using the workspace orientation segment.
- Disktop continuous and mobile web-remote The semantic of the replayable session event remains unchanged. Still workspace state update, does not spread replayable snapshot semantics to desktop continuous main link.

## Log

- Interactive logs such as UI drag save failed, reassoning level integration failed `packages/ui/src/logger.ts`.
- Catalog loading, parsing failed, CDN Service level logs such as download failed, old profile migration successful/failed `createServiceLogger("ModelProviderService")` Or equivalent service logger. The HF path does not hit the information.
- Only changes metadata/provider Recording of changes in behaviour; Display order saves not recorded as registry update.

## Testing and acceptance

- Shared schema test overwrite:
  - `pixcode.model-providers.v1` Catalog file parsing.
  - `pixcode.model-providers.v2` /Provider store resolution.
  - Old Naked Numeric Group `model-providers.json` Automatically migrates to v2.
  - "Resoning Patch" `set` / `unset` Verifys the sum namespace map.
  - `convertModelProviderConfigToPixCodeProviderInput` Transmitt, unput, mobiles extrapolation capabilities and researching.
- service test overwrite:
  - `models.dev` Adapter continues to be available and output uniform catalog mode.
  - `china-llm-pixcode-dev` Aadapter can parse local catalog.
  - After the old provider configuration migrates API Key, enabled, providerMappings, the model display name and the model format are not lost.
  - Display order saves without trigger trigger changed event.
- UI test cover:
  - Sets the order of the page provider navigation drag and drag.
  - Adds a model object that is correctly entered into the draft after the supplier has imported from the catalog.
  - Single models are enabled/disable; Deletes the default level and amends it by applying the rule of integration.
  - Sets the order of the page and chat box grouping changes when editing only for display order, but does not change.
- Manually verify coverage:
  - Desktop Local Workspace: Import Catalog projecter, Settings API Key, chat frames can see model metadata.
  - Remote workspace: program registry snapshot synchronised remote end anent can see the same model capabilities.
  - Cell phone. `/remote`: A list of reconnected models from antach host's anent state, does not create independent provider runtime.

## Order of implementation

1. Expands sharet type and schema, adding a datalog scheme, program store v2 schema and old data migration functions.
2. Abstract catalog source, and put `models.dev` With local China LLM Catalog is converted to a unified datalog model.
3. Change the logic of the program import to write v2 datalog mode `ModelProviderConfig.models` object arrays.
4. Modify angent projection to support effictive kind, mobiles extrapolation and conversions.
5. Adds a new display order to read/store service interface with UI hook.
6. Modifys the provider navigation sorting and drag-and-drop interaction.
7. Change the chat box programr grouping and apply display order on UI side.
8. Retrospect single model editor UI, focus model object fields and existing access/disable.
9. Complete Test, Run `pnpm typecheck` and `pnpm lint`.

## Follow-up

China LLM Catalog CDN • Be a follow-up: use local at the development stage `models_catalog_china_llm_pixcode_2026-06-03.json`, when the catalog process is stabilized, `china-llm-pixcode-dev` Loader Switch to CDN Download and keep the local fallback for development debugging. This should not change the processor schema or PixCode Protocol projection.
