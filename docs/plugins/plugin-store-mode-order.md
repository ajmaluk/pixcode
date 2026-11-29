# Plugin Store Ordering by Interface Mode

## Features & Boundaries

Marketplace ordering applies to the category sections of the Public segment; the composer `@` / `+` picker reuses the same config (see end of doc). Ordering selects `code` vs `work` from the avatar menu's interface mode: `interfaceMode=coding` maps to `code`, `interfaceMode=general` maps to `work`, reusing existing Zustand state, local preferences, and window broadcast mechanisms. Category membership still comes from `listing.category` in the marketplace.

- Only reorders existing categories and plugins; never creates categories, moves plugins across categories, or hides unconfigured items.
- Configured items appear first in array order; remaining items keep existing order. `other` defaults to last unless explicitly positioned.
- Unconfigured category fallback order: `productivity`, `developer-tools`, `utilities`, `finance`, `legal`, `template`, then unknown slugs in code-point order, and finally `other`. Unconfigured plugins: official PDF → PPT → Excel → Word first, then by localized display name.
- Duplicates in ordered lists keep the first occurrence and trim whitespace; unknown category slugs or plugin IDs are ignored. `pluginOrder` keys match exact category slugs; plugins match exact full IDs.
- If one mode is invalid or missing, that mode falls back to default without inheriting the other mode. An empty array means default order.
- Featured, Personal segment, global search, and Installed bar ordering are unaffected; Installed management and install/toggle/runtime are unchanged. See the dedicated section below for hiding the legacy-session restore plugin.
- Each category shows 6 items by default; collapsed previews and expanded lists use the same sorted result.

### Category Adjustments (2026-09-15)

- Removed `guides` category; built-in `pixcode-guide` moved to `utilities`. Clients fold cached `guides` into `utilities`, preserving plugin, install state, and behavior.
- Added known category `legal` ("Legal"); no new plugin added yet.
- Test-env `code` / `work` ordering removed `guides` and added `legal`. Empty categories remain hidden; future plugins declaring `category: legal` will appear at the server-configured position.
- Coverage: merging old guides into utilities, no guides heading, bilingual `legal` label, empty categories produce no cards, future legal plugins sort per config. Migration changes category projection and built-in catalog only, not plugin IDs or functionality.
- List and detail pages share category folding, so cached details also show Utilities. Verified in both test-env modes via real dev mode switching.

## Config Contract

`GET /api/v1/client/configs` → `data.configs.pluginStoreOrder`:

```json
{
  "code": {
    "categoryOrder": ["developer-tools", "productivity"],
    "pluginOrder": {
      "productivity": ["lark-cli@pixcode-plugins-official"]
    }
  },
  "work": {
    "categoryOrder": ["productivity", "finance", "other"],
    "pluginOrder": {
      "productivity": [
        "tencent-meeting-cli@pixcode-plugins-official",
        "lark-cli@pixcode-plugins-official"
      ]
    }
  }
}
```

IDs above are structural examples; copy actual IDs from the catalog at publish time. Both fields per mode are optional. Clients validate with a runtime schema at the service boundary; malformed configs do not enter the sorter.

## State Ownership & Sequencing

```mermaid
flowchart LR
  N[Nacos client_config.yaml] --> S[GetClientConfigs merges fixed & conditional configs]
  S --> C[Independent ClientConfigService request cache]
  C --> H[usePluginStoreOrder display projection]
  M[Existing interfaceMode state] --> L[PluginStoreListView selects code / work]
  H --> L
  P[Official marketplace catalog] --> G[groupItemsByCategory]
  L --> G
  G --> V[Category sections & expanded lists]
```

- Uses independent `IClientConfigService.getSnapshot({ forceRefresh? })` for public fields over the standard `client-config` RPC channel; see [Client Config Service Contract](../client-config-service.md).
- The window-scoped Local Host config service is the sole request/TTL owner; remote workspaces and mobile attachments reuse the same instance. Cache is isolated per endpoint/version/platform with a 1-hour TTL; UI adds no TTL cache.
- Only migrates plugin reads added in this change; existing subscription, security, force-update, off-peak, help, and Built-in chains remain unchanged.
- Reads asynchronously when opening the Store so the catalog renders immediately in default order, then re-sorts for the current mode when config arrives.
- Switching modes only recomputes locally without issuing requests, overwriting UI preferences, or resetting expanded state.
- Manual refresh fetches ordering config in parallel without blocking catalog refresh. Fetch failures keep the active projection (or default on first failure).
- Unmounted components, service switches, and stale responses cannot overwrite newer projections; switching services never shows the prior service's config.
- Missing fields (including config revocation) are valid default configs and clear prior ordering. No periodic polling or persistent migration.
- Desktop, Web, and Mobile share the UI/hook via injected service without touching `workspaceIdentity`, shared-host attachment, `continuous`, or `replayable` session data paths.

## Server Placement

`pixcode-server` already supports `ClientConfigItem.Value:any` and replaces the snapshot on valid Nacos updates. `GetClientConfigs` merges fixed DB configs and conditional configs; later matching conditional configs replace the whole key rather than deep-merging. Both modes are published atomically under one key. No new Go endpoints or migrations are needed; server provides Nacos examples and object-order pass-through regression tests.

## Feature Impact Brief

Changed layers: `option-source`, `presentation`. Mode: `planning → implementation-handoff`.

| UI Scenario                        | Entry / Shared Implementation                                  | Display Owner / Default Source       | Validation & Commit         | Authority / Persistence             | Mode & Isolation                                           |
| ---------------------------------- | -------------------------------------------------------------- | ------------------------------------ | --------------------------- | ----------------------------------- | ---------------------------------------------------------- |
| Public category browse/expand      | `PluginStorePage → PluginStoreListView → groupItemsByCategory` | hook config projection / legacy sort | service schema; read-only   | Nacos / Host in-memory cache        | Shared across desktop/web/mobile; no plugin state mutation |
| Interface mode menu                | Existing `interfaceMode` setting                               | Zustand / `normalizeInterfaceMode`   | Existing `setInterfaceMode` | Local preference & window broadcast | `coding`/`general` maps to `code`/`work`                   |
| Featured/Personal/Search/Installed | Dedicated selectors on same `ListView`                         | Existing catalog/install state       | No new actions              | Existing sources                    | Ordering fully isolated                                    |

Shared: list component, config source, catalog. Existing filter, sort, and install semantics per entry are preserved.

| Tier             | Relationship                                 | Evidence / Checkpoints                                                       |
| ---------------- | -------------------------------------------- | ---------------------------------------------------------------------------- |
| `must-inspect`   | service config → hook → category sort        | `ClientConfigService.getSnapshot`, `PluginStorePage`, `groupItemsByCategory` |
| `must-inspect`   | `interfaceMode` → sort rule selection        | `useIsGeneralMode`, `StoreProvider`                                          |
| `should-inspect` | sort → collapsed top-6 & remaining items     | `PluginStoreListView`                                                        |
| `invariant-only` | Search/Featured/Personal/Installed selectors | `pluginStoreListing`, `PluginStoreListView`                                  |
| `invariant-only` | install/runtime/workspace isolation          | No management service or Agent protocol changes                              |
| `evidence-only`  | schema, service, sort, browser tests         | Coverage table below                                                         |

CodeGraph: neither workspace has `.codegraph/`, so static tracing at depth 2 used `rg`: `Page → ListView → groupItemsByCategory`; `service → provider → client/configs`. State commits occur only in the existing interface-mode setting; ordering config never writes local preferences, plugin catalogs, or tasks.

## Decisions & Coverage Handoff

Two boundaries confirmed: Public categories only; unconfigured items append and `other` can be explicitly ordered. Primary dimensions: `code`/`work` × valid/missing/invalid config × initial/switch/refresh × expanded/collapsed.

| ID     | Setup → Action → Assertion                                                                                                                    | Evidence                      |
| ------ | --------------------------------------------------------------------------------------------------------------------------------------------- | ----------------------------- |
| PSO-01 | Same catalog & dual-mode config → switch existing mode state → categories & plugins re-sort; request count unchanged                          | sort unit tests + browser     |
| PSO-02 | Missing/empty/corrupt mode config → browse → default order; other mode stays valid                                                            | schema + sort unit tests      |
| PSO-03 | Duplicate/unknown IDs, explicit `other` → sort → first wins; no additions/removals/cross-category moves                                       | unit tests                    |
| PSO-04 | Config pending/network error → browse → catalog visible; refresh error preserves prior projection                                             | hook + service tests          |
| PSO-05 | Two services or stale response arrives late → switch service/refresh → does not overwrite newer result                                        | hook tests                    |
| PSO-06 | > 6 items → expand/collapse → unified order and expanded state preserved                                                                      | browser                       |
| PSO-07 | Featured/Personal/Search/Installed on same page → switch mode → original order unchanged                                                      | browser / existing unit tests |
| PSO-08 | Nacos dual-mode nested arrays → parse/override/JSON serialize → two-level array order preserved verbatim                                      | Go tests                      |
| PSO-09 | Official restore plugin installed & featured → browse & search in both modes → all marketplace entries hidden; personal same-name plugin kept | browser + real dev            |

Browser specs live in `packages/ui/test/browser/manual-review/pending/plugin-store-mode-order.*` using real `ListView`, hooks, and Zustand mode state across desktop/390px, ZH/EN, and light/dark themes.

## Retiring Legacy Session Restore Plugin from Marketplace Display

- `restore-legacy-sessions@pixcode-plugins-official` no longer appears in Featured, Categories (including expanded), Search, or Installed quick-bar across Code/Work, Desktop, and Mobile Web.
- Shared `PluginStoreListView` filters the full plugin ID before deriving categories/featured/search so stale cache or server featured lists cannot surface it; personal plugins with the same name are unaffected.
- Only marketplace display entries are removed; the package, installed state, and Plugins management page stay intact so existing installs remain manageable.
- Verified 2026-09-15 via two browser suites (`1200px/en-US/light`, `390px/zh-CN/dark`) and real Electron dev mode switching; typecheck, lint (43 existing warnings, 0 errors), and architecture checks passed.

## Verification Record

- 114 targeted unit tests passed across schema, category sorting, service cache, hook races, and adjacent features.
- Browser cases passed (`1200px/en-US/light`, `390px/zh-CN/dark`) verifying real shared components, hooks, Zustand preferences, DOM order, delayed/failed/revoked configs, and expanded-state preservation.
- `pnpm typecheck`, `pnpm lint` (0 errors, 43 existing warnings), and architecture check (0 violations) passed; `pixcode-server` `config` and `application/client_config` tests passed.
- Real test-env pipeline verified 2026-09-15 (`pluginStoreOrder` appended to `client_config.yaml`, returned identically by `/api/v1/client/configs`, fetched via manual refresh in Electron dev, verified Code/Work category & top plugin orders).
- Real mobile shared-host integration not run; browser cases remain `manual-review/pending`.

## Reusing Ordering in Composer `@` / `+`

- Both entries share `usePluginsMentionProvider`: flattens enabled official plugins in the authority catalog by marketplace category and intra-category order, followed by personal sources in discovery order (conflicts visible but disabled).
- Extracted pure shared sorting helper in `shared` (including `guides → utilities`, default category order, explicit `other`, localized name fallback). Pending/failed/revoked configs keep discovery order without blocking editing or menus.
- Category is display-only metadata on the target Host joined by full plugin ID without altering session frozen identity, capabilities, enablement, or injecting uninstalled plugins.
- `plugins/referenceCatalogWithCategory` reuses the existing query and adds `category`; new clients fall back to the legacy method only on `-32601` and rethrow other errors.
- Config requests stay cached/coalesced in the window Local Host's `ClientConfigService`, fetched when the picker opens, discarded if closed before arrival, and re-sorted locally on Code/Work switches.

```text
workspace/session catalog ── enabled & conflict state ─┐
target Host listing ── category (display-only) ────────┼─ shared sort ─ search match (stable ties) ─ @ / +
window ClientConfigService ── Code/Work config ────────┘
```

| ID     | Scenario & Assertion                                                                                      | Verification                      |
| ------ | --------------------------------------------------------------------------------------------------------- | --------------------------------- |
| PSO-10 | Same catalog has identical Code/Work order in Store and Picker official subset; personal items keep order | pure helper / Provider unit tests |
| PSO-11 | Pending/failed/late-after-close/revoked config never blocks; mode switch sends no requests                | Hook + browser                    |
| PSO-12 | Session identity frozen, category updatable; legacy method omits new field, new method adds `category`    | protocol tests                    |
| PSO-13 | New method `-32601` falls back to legacy method; other errors do not fall back                            | service tests                     |
| PSO-14 | `@` and `+` entries share order; search match prioritized, conflicts disabled, disabled hidden            | browser                           |

### Composer Ordering Verification Record

- Shared UI/Hook/Store sorting and service fallback: 4 test files, 44 tests passed; CLI protocol: 4 tests passed.
- Real `@` / `+` browser cases (`1200px/en-US/light`, `390px/zh-CN/dark`) and existing Store browser regressions passed.
- Verified in Electron dev after restart; root typecheck, bootstrap typecheck, lint (43 existing warnings, 0 errors), and architecture checks passed. Real mobile/remote mixed-version CLI integration was not run on device.
