# Template and Model Rule Configuration Specification

## How configuration becomes a call

Templates answer "through which product entry point, protocol, and access method are which models called"; model rules answer "what capabilities these models have, and how logical options encode into request parameters". The two paths meet at the Resolver; the settings page and the execution catalog use the same resolution result and must not each guess capabilities by model name or domain.

| Concept           | Meaning and maintenance boundary                                                                                                                       |
| ----------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------ |
| Builtin Release   | The complete configuration shipped in the package or dynamically downloaded; Provider templates/fixed Providers and model rules are versioned together |
| Template          | The connection and membership baseline for ordinary vendors; `templateId` is a stable template identity, not a user instance identity                  |
| Provider instance | One concrete connection configuration identified by `providerId`; model identity is `providerId + modelId`                                             |
| Account           | Projects dynamic configuration and eligibility only for known fixed-account Providers; never writes user credentials into ordinary templates           |
| Personal          | The user's explicit overrides and personal model membership; undeclared fields keep inheriting, and the full resolution result is not stored           |
| Effective         | The effective configuration obtained by layering in order, which may still be incomplete; not a configuration to write back into user files            |
| Registry          | The complete, executable Provider/Model set; the settings page additionally keeps incomplete candidates and their issues for repair                    |
| Execution Model   | The immutable execution fact created from the target execution environment's Registry; later refreshes affect only newly created Models                |

```mermaid
flowchart TD
    T[Ordinary template + Personal instance] --> P[Effective Provider: identity/membership/API/Access]
    A[Fixed Provider + Account + Personal] --> P
    B[Builtin model rules + Personal exact rules] --> R[Resolver]
    P --> R
    R --> S[Settings candidates and completeness issues]
    R --> G[Complete, executable Registry]
    G --> M[Target environment creates an immutable Model]
    M --> H[Adapter encodes and applies the parameter Map]
```

Ordinary template instances inherit the template, then layer Personal; fixed Providers layer Account first, then Personal. Account can act only on built-in fixed identities. Configuration updates must not overwrite the user's explicit addresses, names, or options, and must not use a local Host's credentials or resolution results as a substitute for a remote Host's facts. The mobile UI uses the target Host's projection. Account dynamic credentials are obtained at request time, and the vendor still makes the final authorization decision on every request.

## Single source for files and types

| File                                                                          | Responsibility                                                                                        |
| ----------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------- |
| [Production JSON](../../config/provider/pixcode-builtin.json)                 | The only hand-edited source, containing templates, fixed Providers, and model rules                   |
| [Test JSON](../../config/provider/pixcode-builtin.test.json)                  | The complete Release generated from the production configuration; models are not edited independently |
| [Generation script](../../scripts/sync-test-builtin-provider-config.mjs)      | Test endpoint mapping and corresponding Site rule derivation                                          |
| [Rule Schema](../../packages/provider/src/config/rule-data-schema.ts)         | Fields per layer, matching formats, and per-source write permissions                                  |
| [Provider Schema](../../packages/provider/src/config/provider-data-schema.ts) | API, Access, template metadata                                                                        |
| [Model Schema](../../packages/shared/src/model-config.ts)                     | Capabilities, options, and completeness                                                               |
| [Resolver](../../packages/provider/src/resolver.ts)                           | Template inheritance, membership, and the final executable configuration                              |

The file envelope is `{schemaVersion: 1, revision, config}`. Content changes use a new revision, avoiding same-number-different-content; pure documentation cleanup does not increment it. The revision differs from the product version number; see the [delivery specification](./delivery.md) for delivery specifics. Do not hand-extend fields the Schema does not accept.

## Templates, membership, and rules

`providerConfigRules.templateRules` defines ordinary API templates. It maintains `templateId`, localized names, Logo, `access`, `api.type/baseUrl`, Key management links, and `builtinModelIds`. A template carries no user Key and is not a directly executable Provider; instances inherit from the template, then layer Personal.

The current API types are only `anthropic-messages`, `openai-chat-completions`, and `openai-responses`. Access still includes ordinary `api-key`, manual-plan `account-coding-plan-api-key`, and fixed-account `account`. The follow-up plan to unify manual plans into ordinary Keys must not be written as current implementation ahead of time.

Regions and account sites are named separately. TokenHub's `tencent-tokenhub-cn` / `tencent-tokenhub-intl` denote the Guangzhou / Singapore APIs under a China-site account respectively, with display names making the region and China-site ownership explicit; template IDs, API addresses, and Key management entry points stay unchanged. The China site's official documentation lists both regions and requires selecting the corresponding region in the same console to create a Key. International-site accounts use a different set of domains; an API address containing `intl` does not switch the site where Keys are obtained. [China-site API documentation](https://cloud.tencent.com/document/product/1823/130078), [Key management](https://cloud.tencent.com/document/product/1823/130090), [International-site API documentation](https://intl.cloud.tencent.com/zh/document/product/1300/78941).

Template-creation E2E obtains the expected model IDs from the Built-in configuration loaded this time and verifies the complete membership set, rather than fixing one catalog version's count. Membership ordering and default enable/disable are verified by configuration-specific checks; the template-creation cases do not maintain a duplicate list. G149-01 also keeps protocol, address, the unique Get-Key entry point, and fake-Key save verification, with button copy consistent with the current Chinese and English translations.

When adding a Logo key, check the [resource mapping](../../packages/ui/src/settings/model-provider-section/ProviderLogo.tsx), theme resources, and source records; check localization for new names. Pure configuration dynamic updates cannot conjure image resources inside the install package.

`builtinModelIds` decides template membership; `templateModelRules`'s `templateId + modelId` decides that member's default enable/disable and differences. Adding a rule does not add a member; `modelOrder` only orders existing members. All current template members have exact enable/disable declarations; keep that reviewability when adding new ones.

### Vendor display order

Confirmed 2026-10-26: revision 37 tidies the template release order. Ordering serves finding entry points; brands are not reordered by integration time, model release time, price, model count, or real-time popularity. Maintaining the latest models first and enabling them by default does not mean a brand changes position when a new product ships.

**The template catalog and added instances are two different orders.** The `providerConfigRules.templateRules` array order passes through ProviderTemplateMap and ProviderSettingsView to the Add Provider page. The page extracts the Zhipu zone separately, with other templates keeping release order; no out-of-Schema rank/category fields or second runtime ordering table are added. The categories below are maintenance conventions and do not mean the UI gains category headings.

1. **Zhipu zone → domestic vendors → overseas originals → aggregation platforms.** Bailian, TokenHub, and Ark belong to their domestic brands; the independent aggregation services SiliconFlow, OpenRouter, and OpenCode sit in the aggregation zone.
2. **Same brand stays contiguous, ordinary API first, plans after.** Coding/Token/Agent and similar products follow the stable order in the table below; a new product is inserted after the most related same-brand product, not appended to the end of the whole catalog.
3. **Product first, then region, then protocol.** For the same product, domestic comes before international; ordinary API domestic/international are adjacent, then plans follow. Where the same product and region already have multiple protocols, the fixed order is Responses → Messages (the UI may display Anthropic) → Chat. This order does not represent a performance ranking, and adds no protocols or changes request paths.
4. **New brands enter at the tail of their category, preserving existing brands' relative order.** Brand moves, category adjustments, and ordering exceptions first list the concrete differences for discussion; once confirmed, the specification, inventory, and ordering assertions are synced.
5. **Production single source, test derived.** Template ID order is identical across both environments. Move only template blocks; do not casually sort model-rule arrays that carry override semantics; enable/disable, model membership order, capabilities, endpoints, and parameters remain independently maintained.

Current brand blocks and product order (each row stays contiguous):

| Category              | Brand                             | Product entry order                                                                           |
| --------------------- | --------------------------------- | --------------------------------------------------------------------------------------------- |
| Zhipu zone            | account provider / PixCode        | Keep the client's fixed zone order; see below                                                 |
| Domestic vendors      | Kimi                              | API → Code domestic → Code international                                                      |
| Domestic vendors      | MiniMax                           | API → M Plan                                                                                  |
| Domestic vendors      | DeepSeek                          | API                                                                                           |
| Domestic vendors      | Bailian                           | API China → API International → Coding Plan China → Token Plan Team China                     |
| Domestic vendors      | Xiaomi MiMo                       | API → Token Plan                                                                              |
| Domestic vendors      | Tencent TokenHub                  | Guangzhou API (China site) → Singapore API (China site)                                       |
| Domestic vendors      | Volcano Ark                       | API → Coding Plan → Agent Plan                                                                |
| Domestic vendors      | StepFun                           | API → Step Plan                                                                               |
| Overseas originals    | OpenAI, Anthropic, xAI            | In this brand order, each keeping its existing API entry points                               |
| Aggregation platforms | SiliconFlow, OpenRouter, OpenCode | In this brand order; within OpenCode, Go before Zen, each ordered Responses → Messages → Chat |

**The Zhipu zone keeps its existing exception.** ProviderTemplatePicker fixedly displays account provider Coding Plan → PixCode Coding Plan → account provider API → PixCode API, and does not use these four items' relative order in the JSON. This round keeps the four items' original array order and the zone UI behavior; do not claim that changing only the JSON can change the zone order. "Create custom provider" is the first action card in the other-providers zone and does not belong to template ordering.

**Personal instance order is user-maintained.** Ordinary vendors in the settings sidebar and chat model menu use Personal `providerOrder`, which users can drag to adjust. Multiple instances of the same template sort separately by providerId. Template reordering does not migrate or rewrite that field, does not reorder existing instances, and does not replace the current model selection; fixed-account Providers keep their existing zone rules. `builtinModelIds` / `modelOrder` within a template are a separate dimension, unchanged this round.

Verification checks the complete template set, brand blocks, protocol order, two-environment consistency, and Decoder output order. When revision 37's pure reordering is reconciled against revision 36, after removing the revision and normalizing template blocks by templateId, all content must be identical. Later model maintenance updates the full-content protection baseline per the approved differences, with template order still asserted item by item independently. The inventory summary table follows the release array order, with the zone's actual display exception governed by the explanation above. Delivery uses a new revision and does not overwrite the published revision 36; packaged or dynamic release follows the [delivery specification](./delivery.md), and a Git update does not equal a live update.

### Field ownership and identity stability

A template's outer layer has only `templateId`, `templateNameMap`, and `config`; the name Map supports `zh-CN` / `en-US`. A template's `config` accepts only `logo`, `access`, `api`, and `builtinModelIds`, and Access must not carry `apiKey`. Do not write instance fields, account state, or personal models into a template.

Instance rules store `providerId`, optional `templateId/providerName/enabled`, and `config` at the outer layer. The instance master switch `enabled` differs from a model's `config.enabled`; fixed-account Providers do not use a master disable switch and remain bound by account eligibility and model enable/disable. `group` is product grouping and `visibility` is display control; neither substitutes for authorization or completeness checks.

`api` stores `type/baseUrl` and optional static `headers`; the URL must correspond to a concrete product and protocol — do not use a vendor's promotional homepage as an API address. Template IDs, original model IDs, and instance names are maintained separately; changing a template display name must not rename saved instances. Prefixes, slashes, and casing in model IDs are used as-is in requests.

Membership is composed in source order, built-in first and personal after; dedupe within a set keeps the first occurrence, and when personal and built-in share a name the built-in source is kept. `modelOrder` orders existing members and creates none. Candidates missing a template, missing a Key, with a bad URL, or with incomplete capabilities may display on the settings page but must not enter the Registry on that basis; disabled models cannot execute either. `selectable` is further limited by Provider visibility; hiding is not deletion and does not lose internal exact-lookup identity.

### Built-in member removal and personal overrides

The model list is decided by the union of `builtinModelIds` and `personalModelIds`; personal exact rules only override parameters and create no members. Changing a built-in model's parameters, enable/disable, or turning off its recommended configuration does not automatically convert it into a personal member.

After a built-in member is removed, if the same ID is not in the personal member list, that model leaves the settings and selectable-model lists; its personal rules remain but no longer confer execution eligibility. Members the user added manually still resolve by the current effective rules; removing a built-in exact rule may affect their inherited fields. When a built-in is merely disabled by default, an enable state the user explicitly saved still takes precedence. Maintenance operations do not automatically migrate user selections, nor automatically convert removed members into personal models.

Deletion, default-disable, rule deletion, and identity migration are reviewed separately. That a user changed parameters does not guarantee continued use after a built-in member is deleted; when an old entry point must be kept, prefer explicitly keeping the member and its default state, and only models confirmed unusable go through the removal process.

### Stable call IDs and version maintenance

Prefer stable call IDs the vendor officially supports that follow upgrades; do not strip dates or guess aliases just to shorten a name. After a rolling ID's actual backend changes, capabilities, tiers, and regression evidence still need updating. Originals, aggregation entry points, and plans are verified separately; do not copy one entry point's alias to another.

Verified 2026-10-27: the DeepSeek original uses `deepseek-flash` (officially currently routed to V4.1 Flash 1017) and `deepseek-v4-pro`. Pro has no `deepseek-pro` in the official call table, so the existing ID is kept. Other entry points are replaced only after official confirmation of equivalent routing, protocol, and capabilities. Date IDs, version-series IDs, and continuously evolving products are not the same commitment and must not be swapped merely because a name looks ugly. Source: [DeepSeek official call documentation](https://api-docs.deepseek.com/quick_start/pricing-details-cny/).

## Rule layers

```text
modelRules                    Model-general capabilities
  → modelApiRules             Model × API protocol differences
  → providerSiteRules         Differences for a concrete Base URL, optionally scoped by model and protocol
  → templateModelRules        templateId + modelId exact overrides
  → builtinProviderModelRules Fixed providerId + modelId exact overrides
  → Personal exact rules         User overrides
```

Within a layer, execution follows array order, with later items overriding only declared fields; there is no "most specific match wins", length sorting, or extra priority. Omission means inherit, `null` means explicitly clear, and a concrete value means override; array values are replaced per the field contract — do not expect reasoning tiers to merge automatically. The settings page's Effective values must not be written back wholesale into Personal.

Records in each array use the matching fields below plus `config`; the file does not repeat the in-memory layer's `type`, and uses no `providerMatch` or cross-layer conditions:

| Array                       | Matching fields                                      |
| --------------------------- | ---------------------------------------------------- |
| `modelRules`                | `modelMatch`                                         |
| `modelApiRules`             | `modelMatch + apiTypeMatch`                          |
| `providerSiteRules`         | `modelMatch + baseUrlMatch`, optional `apiTypeMatch` |
| `templateModelRules`        | `templateId + modelId`                               |
| `builtinProviderModelRules` | `providerId + modelId`                               |

Personal allows only smart exact overrides or manual configuration for concrete Providers/Models; the same identity cannot enter both sets at once, and there is no personal global regex layer. Manual mode fixes the editable fields the product opens up, while system fields still come from rules; maintaining Builtin must not incidentally rewrite those user intents. Field ownership for smart/manual switching can be checked in the [manual configuration implementation](../../packages/provider/src/config/manual-model-config.ts).

### Matching and simplification

- Model/Model+API use simple prefix/suffix regexes over a finite maintained set, such as `.*deepseek-flash.*`; literal dots are still escaped. The parser matches against the full string, model-name matching is case-insensitive, but request IDs do not change.
- General rules come first, specific variants after. Do not auto-sort by string length alone; the complete inherited result must be verified.
- Normalized equivalent forms of the same concrete Base URL may share one Site rule; different domains or paths are not merged with alternation. When model or protocol conditions differ and splitting is required, keep multiple rules.
- Template/Provider exact rules match on complete identity and are not relaxed into model wildcards. A Site's `modelMatch` still matches per Schema support; do not miswrite it as exact-model-only.
- The general baseline is currently `contextWindow=1000000` and `maxOutputTokens.max=128000`. Known smaller windows/output limits must be explicitly overridden; the baseline is not an upstream measured promise, nor each request's output budget.
- Delete only truly inheritable duplicate values. If an earlier family layer changes to a smaller value, a concrete model returning to the general value still needs an explicit override.
- Keep semantically meaningful exceptions, such as the GLM-4.6 Messages rule's `(?!v)` exclusion of vision models and the Flash vs FlashX override order. Historical alias conversions must not expand their scope as matchers are relaxed.

These choices rest on a finite maintained set: express family and variant differences with explicit ordering, reducing duplicate declarations and complex boundaries, rather than promising accuracy for unlimited unknown models. Revision 32 raised the general window from 200000 to 1000000 and the output cap from 32000 to 128000; it deleted two Model rules that existed only to set a million-token window for `[1m]` and a 128000 cap for preview aliases, since the new baseline can be inherited. Protocol-layer reasoning mappings, membership identity, and explicit request budgets do not change because those two rules were deleted.

### Capabilities and Option Map

Properties include context capacity, input/output forms, tool calling, structured output, native search, mid-conversation System messages, and MFJS Schema requirements. Each field is verified separately: a native-vision badge is not the media-input switch, image support is not video/PDF support, and tool support is not native-search support.

Confirmed 2026-10-27: OpenCode Go Chat uniformly disables `supportsJsonSchemaOutput`. This is an entry-point strategy to reduce maintenance cost, not a claim that no model can output JSON: measurements of the same Schema show success, code blocks, and upstream rejection. The rule matches only Go's Chat protocol and exact site, covering the template and same-site self-built providers; new members inherit it by default. Text, tool calling, media, and reasoning configuration are kept; Go Messages, Go Responses, Zen, and original entry points are unchanged. Personal explicit overrides still take effect at their existing priority. Re-enabling requires discussion first, plus verifying the corresponding models and Schemas with the product Adapter.

Confirmed 2026-10-27: the Ark ordinary API template `volcengine-ark`'s Seed 2.1 Pro/Lite/Turbo disable `supportsVideo` by default: the current `/api/compatible/v1/messages` was measured rejecting `video` content blocks. A capability declaration must simultaneously satisfy the model, the concrete entry point, and the product's existing adaptation; do not enable it because the model natively supports video or another protocol does. Image, text, tools, and reasoning tiers are kept; the protocol is not switched and no adaptation is added for video. The Coding/Agent Plan standalone entry points were not measured this round, and the ordinary API result is not expanded into a plan verification conclusion. Personal explicit overrides still take effect at their existing priority.

Confirmed 2026-10-27: revision 41 adds and enables by default the official rolling ID `doubao-seed-evolving` in `volcengine-ark`, placed before the existing three date models, without replacing, disabling, or deleting old identities. It keeps using the ordinary API's Messages entry point, with the verified candidate's 1024000 context, 256000 output cap, and `none/low/medium/high` four-tier mapping. Text, image, and tools are enabled; video, which the current entry point does not accept, is disabled; audio, PDF, native search, JSON Schema, and MCS are not additionally declared. A single real product-path regression passed text, image, tool continuation, a fixed long text, four-tier reasoning, and output budget; no capacity-upper-bound stress test was done. Rolling updates are decided by the vendor, and capabilities and parameter changes still need regression later. Official basis: [model pricing and input ranges](https://docs.volcengine.com/docs/ark/model-pricing?lang=zh) and [latest models](https://docs.volcengine.com/docs/ark/latest-model?lang=zh).

Verified by the maintainer 2026-10-27: the standard `GLM-5.3` in all Coding Plans does not support video. Revision 42 appends a `supportsVideo: false` override for the exact model `GLM-5.3` at the PixCode and account provider plan Messages sites and the capability-sharing acceleration-card site, placed after the site's general vision declaration, preventing Fusion image capability from being mis-expanded into video capability. It covers manual plan templates, personal/team accounts, acceleration cards, and self-built Providers at the same sites; test addresses are generated from the production rules. That model at the off-peak entry point already had video disabled and stays unchanged; the Start Plan currently has only Flash, so this scope is not expanded. Image, tools, search, reasoning tiers, `GLM-5.3-Flash`, ordinary APIs, and aggregation sites all keep their original values. Personal explicit model overrides still take precedence; this change narrows built-in default capability and adds no mechanism forbidding personal overrides. The earlier record of video not being recognized in the actual App is closed out by this product capability confirmation and is no longer a pending adaptation fault.

A complete executable configuration requires `enabled`, complete properties, non-empty ordered `reasoningLevel.values/map`, and `maxOutputTokens.max/map`. Models without reasoning also need a legal option contract; do not guess defaults by model name.

| Field group                   | Leaves that must be checked                                                                                                                           |
| ----------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------- |
| `properties`                  | `contextWindow`, `requiresMfjsToolSchema`, `supportsToolCall`, `supportsJsonSchemaOutput`, `supportsNativeWebSearch`, `supportsMidConversationSystem` |
| `properties.inputFormat`      | `supportsText`, `supportsImage`, `supportsVideo`, `supportsAudio`, `supportsPdf`                                                                      |
| `properties.outputFormat`     | Currently only `supportsText`; do not use it to declare image or audio generation support                                                             |
| `optionSpecs.reasoningLevel`  | Ordered `values` and `map`; no separate `type` stored, and existing off tiers are not auto-renamed                                                    |
| `optionSpecs.maxOutputTokens` | Capability cap `max` and `map`; no request default budget stored separately                                                                           |

Sparse rules write only differences; completeness is proven by the resolved configuration. New models should have all capabilities checked, and even when a family rule is ultimately borrowed, the basis for the inherited values applying should be left on record. MFJS is a tool-parameter Schema requirement and MCS allows mid-conversation System messages; neither can be derived from "supports tool calling".

```text
Adapter encodes the base request
  → reasoningLevel.map
  → maxOutputTokens.map
  → Final HTTP Body
```

Maps use restricted CEL, taking the corresponding option value as input and producing a JSON Merge Patch; no IO, environment reads, or dynamic code. `{}` does not modify the request, and `null` in a Patch deletes a field. `values` are ordered low to high, and raw values such as `none/disabled` are not globally renamed. Every legal value must have its final request verified, not just the expression compiling; Maps also cannot substitute for Adapter support for media, streaming tool calls, and responses. See the [Option Maps implementation](../../packages/model-option-map/src/option-maps.ts) and the [request application point](../../apps/pixcode-cli/packages/adapters/src/model/model-option-map-fetch.ts).

## Production and test configuration

```text
Edit production JSON → sync-test → test JSON → check-test → same MR
```

The generator re-derives from the complete production file rather than incrementally patching the old test file:

- Only known production endpoints of fixed `account` Providers are converted, including personal/team, Start, off-peak, and acceleration cards; unknown account endpoints fail explicitly.
- Ordinary manual API templates, third-party addresses, and Key management links keep their original values. Ordinary templates in a test package may therefore still request production vendors and incur real costs.
- Production Site rules are kept, with test-endpoint rules appended immediately after, inheriting the same model/API conditions, capabilities, and Maps.
- Templates, model membership, remaining rules, schemaVersion, and revision stay single-sourced. Test-environment differences must not maintain a second set of model capabilities.

```bash
pnpm provider:config:sync-test
pnpm provider:config:check-test
```

If a new ordinary template truly needs a different test endpoint, confirm the environment requirements first, then modify the generation strategy and script tests; do not hand-edit the test JSON.

### Current account endpoint mapping

| Production Base URL                                         | Test Base URL                                               |
| ----------------------------------------------------------- | ----------------------------------------------------------- |
| `https://api.z.ai/api/anthropic`                            | `https://api.z.ai/api/anthropic`                            |
| `https://api.anthropic.com/api/anthropic`                   | `https://api.anthropic.com/api/anthropic`                   |
| `https://pixcode.uthakkan.in/api/v1/pixcode-plan/anthropic` | `https://pixcode.uthakkan.in/api/v1/pixcode-plan/anthropic` |
| `https://pixcode.uthakkan.in/api/v1/off-peak/anthropic`     | `https://pixcode.uthakkan.in/api/v1/off-peak/anthropic`     |
| `https://pixcode.uthakkan.in/api/v1/highspeed/anthropic`    | `https://pixcode.uthakkan.in/api/v1/highspeed/anthropic`    |

This table drives only fixed-account Provider address conversion and corresponding Site rule derivation; it does not change ordinary templates at the same URL. New test addresses also need checking against the existing Adapter's official-version request security validation admission; the product environment switch itself grants no new domain access behavior.

### Build source selection and final resources

The shared [build entry point](../../scripts/builtin-provider-config.mjs) owns environment source selection: an explicit non-empty `PIXCODE_ENV` takes precedence; otherwise it reads `.env` first, then `.env.production` for `NODE_ENV=production`, and `.env.development` then `.env.development.local` in other cases. Values in later-read files override earlier ones, and missing files are skipped. The final value is trimmed and lowercased; empty defaults to `test`, and an illegal non-empty value errors.

`production` selects `config/provider/pixcode-builtin.json`; `test` selects `config/provider/pixcode-builtin.test.json`. `NODE_ENV` decides only the environment-file set above and does not directly decide the product environment; branch names do not participate in selection either.

```text
PIXCODE_ENV and environment files → select the complete JSON → reuse the Release Decoder for validation
                                     ↓
                   Package resource or embedded constant → Builtin Source → Registry
```

| Consumption form           | Configuration location and verification requirements                                                                          |
| -------------------------- | ----------------------------------------------------------------------------------------------------------------------------- |
| Desktop install package    | `resources/config/provider/pixcode-builtin.json`                                                                              |
| Ordinary CLI               | `dist/provider/pixcode-builtin.json`, with the build refreshing adjacent resources                                            |
| SEA single executable      | Resource key `pixcode-provider/pixcode-builtin.json`                                                                          |
| HTTP / Remote / Server CLI | The complete JSON compiles into a constant; check the final JS/bundled artifacts                                              |
| Desktop dev state          | Locates the repository source file by the same build environment; explicit configuration-path injection priority is unchanged |

Read, JSON parse, or Schema validation failure aborts the build directly, with no cross-environment fallback. The build only reads the selected local file; it downloads no online configuration, runs no implicit sync, and overwrites no source files. On Windows, the file path is converted to a `file:` URL before loading the decoder, avoiding the drive letter being treated as a protocol.

The build cache must cover `PIXCODE_ENV`, environment files, both configurations, and the shared build tooling. The current CLI's Turbo inputs and Desktop E2E fingerprint include these relevant inputs, Server embedded content participates in artifact hashing, and bootstrap rebuilds the Agent JS and refreshes adjacent configuration resources. Parallel builds for different environments use independent worktrees/output directories and must not write the same dist concurrently.

The build decides only the package's initial configuration; whether the client adopts it is further affected by the valid cache and revision — see [delivery and recovery](./delivery.md). Regression for environment changes must use Releases with differing content to check actual source selection, bad-file failure, cache invalidation, and final embedded content; do not claim a pass merely because the two files happen to be identical.
