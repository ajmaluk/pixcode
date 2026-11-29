# Plugin Marketplace UI/UX Specification V2 — Plugin Store Redesign

## Plugin Manifest and Catalog Fault Isolation

External manifests' unknown extension fields normalize at CLI read boundaries with original files unchanged; known-field type errors produce only those plugins' diagnostics. Pages handle `plugins/list` and `plugins/overview` results separately: one failure retains the other's successful data with errors shown, without rerequesting the same failed APIs. On catalog failures source availability stays unknown without misjudging installed plugins as orphan installations; on list failures old capability information does not carry over. Dual failures retain errors. Successful retries clear this load's errors. Existing workspace, scope, and revision stale-response isolation rules are unchanged.

```text
CLI external manifests → normalization / single-plugin diagnostics → strict protocol → plugin lists
CLI marketplace catalogs ───────────────────────────────→ marketplace catalogs
                                      Two items close out independently → current views
```

> 2026-07-14 full rewrite. This version remakes plugin settings pages into display-oriented "plugin store pages", replacing the 2026-06 "Installed / Marketplace dual tabs + left marketplace switcher" information architecture. Old IA, per-marketplace grouped-limit strategies, and browse-page layout sections are wholly void (see git history); specifications still valid and inherited: `plugins/describe` on-demand component-detail protocol, CLI-authoritative component enumeration (`PixCodePluginInfo.components`), honest degradation principles, and "Name — Description" two-line rendering.
> Terminology follows root [CONTEXT.md](../CONTEXT.md); key decisions are in [ADR-0001 (listing in catalog layer)](./adr/0001-store-listing-in-marketplace-catalog.md) and [ADR-0002 (intentional deviation from DESIGN.md restraint)](./adr/0002-plugin-store-style-deviation.md).

> 2026-10-12 update: marketplaces gain community segments, UI capability zones, and Side Pane entries; management completes inside marketplaces retaining project configuration. See [Interaction Scope](./plugins/plugin-market-interactions-scope.md) for current implementation boundaries and verification.

## Background and Goals

List-page and detail-page visuals and interaction:

- List pages: titles and top-bar actions (including plugin-management entries) on one row, public/community/personal segments and search boxes on one row, Featured zones + category-section two-column card flows, groups default fully expanded supporting manual collapse.
- Detail pages: large icons + names + one-line descriptions, top-right "…" and "Try now", hero images embedding example-prompt capsules, long descriptions, "MCP Servers" and "Skills" component sections, "Information" sections (developer/category/version/website/privacy policy/terms of service).

Public and community segments jointly use official marketplace `pixcode-plugins-official` (built-in plugins + CDN zip plugins, catalog source `https://pixcode.uthakkan.in/zcode/official-plugin/marketplace.json`), distinguishing maintenance ownership by publication entries' `publisherType`; personal segments carry all other personal sources (claude-plugins-official, user-added marketplaces, inline).

### Official Marketplace Single Identity and Merge Contract

`pixcode-plugins-official` is PixCode official marketplaces' sole id. Built-in and CDN plugins are not two marketplaces but two catalog shards of one marketplace; `pixcode-plugins` marketplaces and `<name>@pixcode-plugins` plugin ids must not register, display, or generate again.

```text
App built-in catalog shards ─┐
                  ├─ merge by name (CDN first) ─> pixcode-plugins-official/marketplace.json
CDN catalog shards ─────┘                    └─ all plugin ids: <name>@pixcode-plugins-official
```

Boundary decisions (user-confirmed 2026-07-15):

| Boundary             | Decision                                                                                                  | Pruning / non-goals                                                                      |
| -------------------- | --------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------- |
| Marketplace identity | Built-in and CDN uniformly use `pixcode-plugins-official`                                                 | No `pixcode-plugins` aliases retained, no old test-data migration                        |
| Refresh semantics    | Refreshing official marketplaces replaces only CDN shards, then remerges with current app built-in shards | CDN refreshes must not delete or rewrite built-in plugin caches                          |
| Same-name conflicts  | CDN marketplace entries win, ignoring built-in shards' same-name catalog entries                          | Only merged-catalog selection changes, without deleting or rewriting app built-in caches |
| Update sources       | Built-in shards update with app versions; CDN shards update via marketplace refresh                       | Built-in plugin binaries do not become CDN hot updates                                   |
| UI                   | Marketplace-source management shows one refreshable PixCode official marketplace only                     | No separate built-in source rows or CDN source rows                                      |

State ownership and persistence:

| State                                 | Authority                                                            | Local projection                                             | Verification evidence                 |
| ------------------------------------- | -------------------------------------------------------------------- | ------------------------------------------------------------ | ------------------------------------- |
| Built-in catalog shards               | Current app bundle / SEA assets                                      | Built-in shard snapshots under official marketplace catalogs | Seed unit tests, cache markers        |
| CDN catalog shards                    | Official CDN manifests                                               | CDN shard snapshots under official marketplace catalogs      | Refresh unit tests, network responses |
| Merged catalogs                       | The two shards above merged by name                                  | `marketplaces/pixcode-plugins-official/marketplace.json`     | overview / install unit tests         |
| Marketplace sources and refresh times | Sole `pixcode-plugins-official` records in `known_marketplaces.json` | UI marketplace summary                                       | Protocol results, settings pages      |

Accepted regression cases:

| Case                      | Setup                                             | Action                          | Assertions                                                                   | Evidence                |
| ------------------------- | ------------------------------------------------- | ------------------------------- | ---------------------------------------------------------------------------- | ----------------------- |
| `official-merge-initial`  | New storage, app built-in shards only             | Open plugin pages               | Single official marketplaces; built-in plugins visible; sources point to CDN | manifest + overview     |
| `official-merge-refresh`  | Existing built-in shards, CDN returns new plugins | Refresh official marketplaces   | New plugins use `@pixcode-plugins-official`; built-in plugins remain         | manifest + protocol     |
| `official-merge-conflict` | CDN contains built-in same-name entries           | Refresh official marketplaces   | Retain CDN entries ignoring built-in same-name catalog entries               | manifest + adapter test |
| `official-merge-reseed`   | Cached CDN shards                                 | Restart/reseed built-in plugins | CDN entries remain; merged catalogs rebuild by new built-in shards           | filesystem test         |

Desktop, Web, and mobile share `IPluginManagementService` and the same CLI storage contract; this work adds no client modes, workspace identities, or replayable branches; representative UI unit tests cover shared components, with desktop CDP verifying refresh interaction at runtime. Conversation E2E state spaces are unaffected, so conversation case catalogs do not change.

## Non-Goals (Not This Phase, YAGNI)

| Item                                                                                 | Reason / future anchor                                                                                                                                                                                                                                                        |
| ------------------------------------------------------------------------------------ | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| MCP server / skill **per-item toggle switches** (per-row Switches and MCP row gears) | Backends have only plugin-level `plugins/setEnabled`. This phase's component sections **list only without switches**; per-item switches need new per-component disable configuration + protocol methods + runtime (MCP merging, skill discovery) effect, in later iterations. |
| Top-bar "Plugins / Skills" dual pill tabs                                            | Skills are independent settings areas, not merged this phase.                                                                                                                                                                                                                 |
| Top-bar "Local / Remote" dropdowns                                                   | Existing SSH remote-sync entries move into manage-installed views without view switching.                                                                                                                                                                                     |
| "New Plugin" scaffolding                                                             | Top-bar New buttons this phase open "Add Marketplace Source" directly only.                                                                                                                                                                                                   |
| Filter/sort icons at public/community/personal segment rows' right ends              | Semantics undefined; category sections already carry navigation, omitted first.                                                                                                                                                                                               |
| Ratings, download counts, README rendering                                           | No data sources.                                                                                                                                                                                                                                                              |

### Lifecycle E2E Known Gaps

2026-07-15 plugin-management lifecycle cases establish green contracts only for currently existing, product-semantics-confirmed entries. Entries below inconsistent with specifications or underlying capabilities register as bug candidates, not masked this round by bypassing UI or relaxing assertions:

| Bug candidate                            | Current fact                                                                                                                  | This round's test boundary                                                                  |
| ---------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------- |
| Installation cancel entries missing      | Install buttons show only loading/disabled; protocols have cancellation but store UI has no cancel actions                    | Verify busy states during installation without claiming cancellation covered                |
| Source Validate/Diagnose entries missing | Adding sources validates; source-management pages expose only updates and deletion                                            | Cover add validation, updates, and deletion without claiming standalone diagnostics covered |
| Inline plugins expose uninstallation     | Store generic menus render uninstallation, but inline plugins lack marketplace installation records for normal uninstallation | Cover inline display and availability only, without performing uninstallation               |

### Semantics for Installed Plugins When Deleting Personal Sources

Deleting sources removes only catalog discovery and update relationships, without cascading deletion of already-installed plugins, configurations, or data. Plugins entering `Orphaned Installed Plugin` states remain in marketplace cards, details, and management pages, continuing to support configuration, enable/disable, running, and uninstallation; update entries must hide or disable with honest source-missing prompts. Re-adding the same sources restores plugins' catalog details and update capabilities. See [ADR-0003](./adr/0003-marketplace-source-removal-keeps-installed-plugins.md) for full decisions.

## Information Architecture

Plugin settings pages' content areas wholly replace with **plugin store pages** (hosts unchanged: still Settings → Plugins sections, without touching global navigation or `SettingsPage` containers). Three views:

```mermaid
flowchart TD
    Store["Store list page (default)"]
    Detail["Plugin detail page"]
    Manage["Manage installed view"]

    Store -- "Click ordinary plugin cards" --> Detail
    Detail -- "← Back (retaining segments and scroll positions)" --> Store
    Store -- "Top-right plugin-management entries" --> Manage
    Manage -- "← Back" --> Store
    Manage -- "Click plugin rows" --> Detail

    Store -- "Top-bar New → Add marketplace source" --> AddSource["Add marketplace source overlay (existing capabilities incorporated)"]
    Store -- "Top-bar gear → Marketplace source management" --> Sources["Marketplace source management (update/validate/delete existing sources)"]
    Detail -- "Try now" --> NewPluginDraft["Standard new tasks (prefilling canonical Plugin references only, without auto-sending)"]
    Detail -- "Example prompts" --> NewPromptDraft["Standard new tasks (canonical Plugin references + prompt prefills, without auto-sending)"]
```

Views switch within the same containers (following existing list↔detail in-place switching patterns) without new routes.

## List-Page Specification

Top to bottom:

### 1. Top Bar

- Titles and action groups on one row: titles left, action groups right; wrapping at narrow widths. All buttons use `secondary`, icon-only buttons `icon-lg`, text buttons `lg`. Order:
  - **Refresh** (Manual Refresh): triggers `plugins/marketplace/update(null)` (all marketplaces), reusing existing loading states; unrestricted by auto-refresh throttling.
  - **Catalog Auto-Refresh**: after entering store pages refreshes only `pixcode-plugins-official`, judged by `now - max(lastUpdated, lastAttemptAt) >= 10 minutes`. `lastUpdated` comes from Host user-level catalog persistence; `lastAttemptAt` is attempt times within Renderer modules, placeholdered at initiation, retained across page remounts, zeroed on process restart. Failures and in-flight requests within windows do not reinitiate on page reentry; successful manual refreshes update persisted times. No new timed polling; no automatic fetching of `claude-plugins-official` or personal sources, avoiding unloaded GitHub marketplaces executing long-timeout requests on every entry. Auto-refreshes show no update-discovery toasts, following existing loading/error feedback. Desktop and Web share this UI and service without changing user inventory, workspaceIdentity, or request routing.
  - **Gear**: enters **marketplace source management** — existing marketplace source management capabilities relocated (listing existing sources: update/validate/delete/diagnose). "Add" is not here. Marketplace source rows sort by: `pixcode-plugins-official` and `claude-plugins-official` fixed at top; other custom sources descending by `lastUpdated`; custom sources missing `lastUpdated` sink; same-time stable sorting by localized display names.
  - **Add**: dropdown menus containing plugin creation and marketplace-source addition, incorporating existing AddMarketplacePopover github / git / URL / local-path (including drag-drop) capabilities. Zero backend additions.
  - **Plugin Management**: `secondary + lg + font-medium` text buttons entering in-marketplace management views.

"Add Plugin Marketplace" and "Marketplace Sources" dialogs uniformly use `text-ui-lg` titles and `text-ui-base` body and auxiliary information. Add dialogs' text action buttons use `size="lg"`; marketplace source rows' icon-only actions use `size="icon-lg"`. Inputs keep `size="lg"` component standard heights without extra height overrides.

Plugin-detail titles' right actions follow settings pages' unified sizes: more menus use `outline + icon-lg` carrying enable/disable operations; title rows show no separate `Switch`. Try now and install buttons use `size="lg"`. Try now uses buttons' default rounding without inheriting hero prompts' capsule rounding; hero-zone prompt actions retain capsule rounding. Action groups arrange vertically centered; list cards still use compact sizes.

### 2. Title Area

- Titles "Plugin Marketplace" use `text-ui-xl` (DESIGN.md first-level titles). No subtitles shown, compressing header information density.

### 3. Search Box

- Same rows as source segments: segments left, search boxes right-aligned at max width `max-w-xs`; wrapping to next lines at insufficient widths. Rounded corners, magnifying-glass prefixes, placeholder "Search plugins".
- Chinese names support toneless full pinyin and initials (feishu, fei shu, fs); English interfaces also use listings' Chinese names. Sharing matchers with management pages, without typo fuzzy matching or sorting changes.
- Searches scope to current source segments, retaining public, community, and personal switching entries. Nonempty inputs show those segments' matching cards; clearing restores groups and UI zones.

### 4. Plugin Management Entry

- Installed icon strips are removed; top-bar action groups' "Plugin Management" entries enter in-marketplace management views.
- Reusing PluginsSection, separating global installation from project configuration; project overrides can restore inheritance.
- "Browse all plugins" returns from management views to marketplaces, retaining sources, searches, and management scopes.
- More menus only pause/enable and uninstall. Upgrades remain independent operations on cards/management rows/details; restoring inheritance sits in details.

### 5. Public / Community / Personal Segments

- Public by default. Official catalogs' external entries show in community; other personal sources enter personal only, even when self-declaring maintenance ownership.
- Sources, use categories, and UI capabilities are mutually independent. Legal `ui.surfaces` publish as `ui` in `componentTypes`, judged by actual manifests after installation. Pausing does not change UI classification.
- Each segment's "App Plugins" zones share group expand/collapse with use categories: showing all by default, manually collapsible to the first 6 beyond 6, expandable in place. Removing "View all" and independent UI lists, no longer needing zone return entries; manual selections save per source segment, with searches and clearing searches not changing those selections. Installed UI cards open interfaces, paused states enable successfully before opening, uninstalled cards enter details or install.
- UI details show interface capabilities and zoomable effect images. Desktop locally reuses existing sessions; other clients opening prompt unsupported temporarily; all retain installation management.

### 6. Public Segment Content

- **Featured zones**: rosters come from CDN catalogs' top-level `featured: string[]` (ordered). Zone titles "Featured" (i18n). Two-column cards.
- **Category sections**: remaining plugins aggregate by `category`, fully expanded by default. Beyond 6 cards retain "Collapse" entries; after users manually collapse only the first 6 show, the rest folding into bottom rows: `[first 3 small icons] View A, B, and N more`, clickable to expand again. No quantity-based automatic folding this time; newly appearing groups also expand by default; current pages retain users' manual selections. Plugins without `category` enter "Other" zones (last by default).
- Categories and plugins within categories support server-side ordering by interface mode; see [Mode Ordering Contract](plugins/plugin-store-mode-order.md). Programming mode uses `code`, general mode `work`; unconfigured items append in original order, explicit configuration allowing "Other" position adjustments. Featured and other lists are unaffected.
- Category sections' title Dividers use `surface` semantic colors; top/bottom padding totaling 32px (16px each), forming stable 32px spacing between adjacent categories. This spacing affects catalog categories only, without changing search or segment-control layouts.
- Uninstalled **built-in plugins** (restorable) appear normally in public segments with card buttons "Install" (via `plugins/restoreBuiltin`).
- Category display names follow i18n known mappings (e.g. `productivity` → Productivity); unknown categories display as-is.
- Guide categories merge into utilities, with old `guides` catalog caches also merging into `utilities`. `legal` displays as Legal, following rules showing sections only with plugins; no new legal plugins currently.

### 7. Personal Segment Content

- Displaying each personal source's candidate plugins grouped by marketplace (group titles = marketplace display names), groups descending by `lastUpdated` — most recently refreshed/added marketplaces on top (visible immediately after successful-add jumps); missing refresh times sink, same-time or all-missing falling back to display-name alphabetical order. Two-column cards within groups, fully expanded by default, following public categories' same manual collapse/expand behavior.
- Inline plugins display grouped like local-directory marketplaces.
- Recommended zones are offline: personal segments no longer top with in-repository curated rosters.

### 8. Cards

- Structure: icons (40px rounded) · display names (bold) · one-line truncated descriptions · right actions.
- Right actions: uninstalled → "Install" capsule buttons (spinner while installing, cancellable, following existing operation flows); installed → "…" menus: enable/pause, uninstall (via existing confirmation dialogs). > 2026-10-11 revision: cards and details enable/disable via "…" menus, cards showing current projects' effective states; management lists retain original plugin-level switches.
- Installed with updates available: titles' right appends "Update available" badges (`Download` `size-3` icons + `settings.plugins.list.updateAvailable`, success-semantic-color capsules, `text-ui-sm`, same specifications as plan badges side by side); right action areas append "Update" capsule buttons before "…" menus (spinner while updating), updates not duplicated into "…" menus. Badge and button display conditions exactly match detail pages' update entries.
- Ordinary plugins and uninstalled UI plugins clicking card bodies → detail pages; installed UI plugins → open, enabling successfully before opening when paused. Independent detail entries can still view information and configuration.

## Detail-Page Specification

Top to bottom, single-column centered (max-width per design drafts):

1. **Headers**: after large icons (64px), display names and actions keep the same horizontal rows: `display name | "…" menu | Open / Try now / Install`. Display names may shrink-truncate; action areas do not shrink; one-sentence descriptions and source-missing prompts occupy next lines alone, never between display names and actions.
   - "…" menus: consistent with card menus (enable/pause, uninstall). Restoring inheritance is independent detail operations.
   - Primary buttons: installed ordinary plugins → "Try now"; installed UI plugins in session right marketplaces → "Open" (paused states "Enable"), in main-navigation marketplaces → "Try now"; uninstalled → "Install".
   - Cards and management-page rows: whole rows enter details without independent "Details" buttons; only session right marketplaces add "Open / Enable" at card and management-row ends. Clicking "Try now" reuses Root standard new-task actions, prefilling only `[@Plugin](plugin://stable-id)` structured mentions without example text or auto-sending.
2. **Hero zones** (rendered only with `heroImage`): rounded banner images with vertically stacked **example-prompt capsules** (from `examplePrompts`, each: document product icons + plugin-name prefixes + prompts + → buttons). Document Skills examples use UI-bundled `documents@2x.png`, `pdf@2x.png`, `spreadsheets@2x.png`: DOCX/Word maps documents, PDF maps pdf, XLSX/Excel/CSV maps spreadsheets; unrecognized falling back to documents without repeating plugin avatars. Desktop banners use roughly `3:1` wide-short ratios with large rounding; mobile retains minimum heights; bases reuse guide dialogs' `ThemeHeroVisual` theme-aware colored gradients and light spots, images overlaid translucently with lightweight dark masks. Without images, with transparent images, or on load failures colored backgrounds remain without degrading to ordinary button lists. Prompts arrange at visual centers by natural content widths. Capsules use dark translucent backgrounds with large rounding, body text wrappable without single-line truncation; plugin names use muted colors, prompts primary white, arrows in independent circular weak surfaces. Clicking capsules → reuses the same Root standard new-task actions as "Try now", exiting Settings and prefilling `[@Plugin](plugin://stable-id) + space + example prompt` into input boxes, **without auto-sending**. Canonical links must reuse Composer `@` Picker constructors; Agent sides still recognize only destination stable IDs without new second Plugin reference states. Clicking capsules with plugins uninstalled first guides installation (equivalent to clicking "Install"), staying on detail pages without new sessions; clicking again after installation enters drafts. Without `heroImage` but with `examplePrompts` → imageless pure capsule lists; with neither → whole zones unrendered.
3. **Long descriptions**: listing `description` (taking `description_i18n` by locale, falling back to `description`).
4. **Component sections**: in "MCP Servers", "Skills", "Commands", "Subagents", "Hooks" order, rendering nonempty groups only. Each zone: zone titles + count badges + dividers + entry rows (small icons/letter avatars + names + truncated descriptions), the same row style applying to all five types. **No per-item switches or inline gears this phase** (see non-goals). Resource icons must keep the same semantics as each settings list: MCP servers use `Server`, skills `WandSparkles`, commands `Terminal`, subagents `Bot`, Hooks `Anchor`; detail pages must not build similar but inconsistent icon mappings.
   - Data sources unchanged: installed → `PixCodePluginInfo.components` (CLI-authoritative enumeration); uninstalled candidates → `plugins/describe` on-demand fetching (loading / failure degradation / cache rules following V1: failures fall back to componentTypes labels + honest prompts, never fabricating).
5. **Information zones**: label-value two columns: Developer · Category · Version · Website ↗ · Privacy Policy ↗ · Terms of Service ↗. Links use external-link icons opening in system browsers, https only. Values per "listing priority"; rows without values omit entirely.
6. Hook details, userConfig configuration items, rootPath, and other advanced information: collapsed zones "More details", following existing `PluginConfigControls` and hook-detail rendering, outside main visual layers. With updates and sources still existing, update prompts and buttons show above collapsed zones; orphaned plugins must not show those update entries.

Personal-source plugins follow the same detail layouts, converging naturally via degradation matrices (usually without hero/prompt zones, letter avatars, information zones retaining only manifest-fallback developers/websites/versions).

## Data Model and Schema Extensions

### Completing Claude Official Marketplace Icons

`claude-plugins-official`'s upstream catalogs do not guarantee `icon` for every plugin. When refreshing that marketplace, Agents can obtain optional icon mappings from PixCode CDN's `https://pixcode.uthakkan.in/plugins/assets/icon-sources.json`, completing catalog entries missing `icon` by plugin `name`:

- Affecting `claude-plugins-official` only; user-added marketplaces, inline plugins, and orphaned installations do not apply by name, avoiding cross-marketplace same-name plugin icon misuse.
- Marketplace entries' own `icon` takes priority; mappings must not override.
- Mappings consume only `name`, `icon`, `mimeType`, `sha256`; material-provenance fields must not enter protocols, logs, or UI.
- `icon` must be safe relative PNG paths, final URLs fixed under `https://pixcode.uthakkan.in/plugins/assets/`.
- Marketplace manifests are primary data; icon mappings are optional enhancements. Mapping download or parse failures must not fail marketplace refreshes; with old caches continue using them, without caches or on misses degrade by unified Blocks icons.
- Mappings fetch and cache at marketplace update stages; `plugins/overview` initiates no per-entry icon network requests.
- Existing migration: when Agent processes first handle some plugin storage's `plugins/overview`, start one background best-effort icon-only enrich for existing `claude-plugins-official` catalogs. Overview immediately returns existing catalogs; migration refetches no Git marketplaces, modifies no `lastUpdated`, holds no plugin storage locks during network fetching, locking briefly only before write-back while rereading manifests. Failures do not affect overview, retrying after next Agent process starts; completion results become visible from subsequent overview.

```text
update claude-plugins-official
  ├─ fetch marketplace manifest
  └─ fetch icon-sources.json (failures degradable)
            ↓
     Validate and cache name → icon
            ↓
     Complete missing listing.icon only
            ↓
     plugins/overview → PluginStoreAvatar

existing catalog after upgrade
  → first plugins/overview returns current catalog immediately
  → background fetch/cache icon-sources.json (no locks during network stages)
  → acquire plugin storage lock
  → re-read + enrich cached claude-plugins-official/marketplace.json
  → later plugins/overview → PluginStoreAvatar
```

### CDN / Marketplace Catalog Entry New Fields (All Optional)

`marketplace.json` top levels already have `name` / `description(_i18n)` / `owner` / `plugins[]`, adding:

| Field                                    | Level     | Type                                               | Use                                                            |
| ---------------------------------------- | --------- | -------------------------------------------------- | -------------------------------------------------------------- |
| `featured`                               | Top level | `string[]` (plugin names)                          | Public segments' Featured rosters and ordering                 |
| `displayName` / `displayName_i18n`       | Entry     | `string` / `Record<locale,string>`                 | Card/detail display names (missing falls back to `name` slugs) |
| `icon`                                   | Entry     | `string` (https URLs or in-package relative paths) | Cards, installed strips, detail-header icons                   |
| `homepage`                               | Entry     | `string` (https URL)                               | Information zones · Website                                    |
| `privacyPolicy`                          | Entry     | `string` (https URL)                               | Information zones · Privacy Policy                             |
| `termsOfService`                         | Entry     | `string` (https URL)                               | Information zones · Terms of Service                           |
| `heroImage`                              | Entry     | `string` (https URLs or in-package relative paths) | Detail hero banners                                            |
| `examplePrompts` / `examplePrompts_i18n` | Entry     | `string[]` / `Record<locale,string[]>`             | Hero-zone prompt capsules                                      |
| `requiresPaidPlan`                       | Entry     | `boolean` (only `true` effective)                  | Apricot coding-plan badges at card/detail titles' right        |
| `regions`                                | Entry     | `("cn" \| "global")[]`                             | Targeted display by login region (see next section)            |

Existing usable fields continue passthrough: `category`, `author{name,url?}`, `description_i18n`, `keywords`.

- Paid-plan prompts: `requiresPaidPlan` takes effect only at explicit boolean `true`; ambiguous spellings like `"true"` / `1` all treat as no plan required, avoiding catalog errors attaching paid prompts to free plugins. Fields describe "use conditions" (needing paid plans to work well), not that plugins themselves are paid products — purely display marks, not participating in installation gates or billing. Naming deliberately binds no specific plan product names; plan renames or copy-caliber changes need no field changes.
- Card and detail titles use apricot capsule visuals with `size-3` small crown icons before copy; light themes reference `#FFE3C8` backgrounds and `#4B280F` text, dark themes same-hue dark bases with light text; colors must provide via plugin-plan-badge dedicated tokens. Badge text uses `text-ui-sm`, showing "Coding Plan" in English (Chinese locales show localized equivalents); full condition explanations remain in hover/focus Tooltips without reading 150% campaign configurations.

- Image fields: CDN entries use absolute https URLs; **built-in plugins** complete isomorphic listing metadata in in-repository `official-plugin-definitions.ts`. Official built-in plugins needing to override old caches or unpublished CDN materials can select client-bundled icons by complete official plugin ids via shared icon resolvers; currently Documents, PDF, Presentations, Spreadsheets, Image Search, and Plugin Creator use this path, personal marketplaces' same-name plugins must not reuse. Other icon/hero distribute as bundled resources with apps (seed generating marketplace.json writes resolvable local paths). Accepting https and controlled local resources only, discarding other schemes.
- i18n value rules unify: `x_i18n[locale] ?? x`.

### Targeted Display by Login Region (2026-11-17)

Marketplace catalog entries can declare visibility only to domestic or only overseas users. Stores display corresponding plugins by current login entries.

Fields and defaults:

- Entry fields `regions?: ("cn" | "global")[]`. `cn` is domestic, `global` overseas.
- CLI reading catalogs retains only `cn` and `global` values, deduplicated. Unknown values ignore without errors: when new values add later, old clients will not wholly fail page parsing over one unreadable value.
- Fields missing, non-arrays, or empty after filtering: listings write no `regions`, meaning all regions visible.
- Whenever entries carry `regions`, filtering applies without distinguishing official marketplaces, community, or personal marketplaces.
- Synthesizing manifests (generating from catalog entries without `plugin.json`) removes `regions`, like other catalog-layer fields.

Login-region caliber (`resolvePluginLoginRegion`, `packages/ui/src/settings/pluginStoreListing.ts`):

Regions have three states: known regions (`cn` / `global`), confirmed logged out (`none`), unknown (`unknown`).

| `useOAuth()` states                                                                                 | Region    | Store browse lists                                 |
| --------------------------------------------------------------------------------------------------- | --------- | -------------------------------------------------- |
| `loadingProviders` true (first reads or rereading)                                                  | `unknown` | Hide entries carrying `regions`                    |
| `activeProviderReadFailed` true (reading `activeProvider` or channel lists failed)                  | `unknown` | Hide entries carrying `regions`                    |
| Reads succeed, `activeProvider` is `zai` (overseas entry)                                           | `global`  | Show only unmarked and `global`-containing entries |
| Reads succeed, `activeProvider` is `zai_cn` (domestic entry) or `account-provider` (legacy channel) | `cn`      | Show only unmarked and `cn`-containing entries     |
| Reads succeed, `activeProvider` is `null` (confirmed logged out) or other channels                  | `none`    | No filtering, all shown                            |

- Why `unknown` exists: `activeProvider` initial values are `null`, also `null` before read-back and on read failures. Early implementations treated all three `null` as logged out, so targeted plugins flashed on first screens and read failures, with marketing jumps possibly opening hidden plugins' details meanwhile. Now only successful reads yielding `null` count as confirmed logged out.
- When unknown, unmarked plugins display normally, installed plugins display normally, hiding only uninstalled entries carrying `regions`.
- During rereads (e.g. account switches while stores persist triggering `refreshProviders`) `loadingProviders` true again, also treated as unknown, displaying by new regions after reads complete. Next reads starting clear failure marks; successful reads restore normal filtering.
- Marketing jumps (`marketingNavigation`) do not judge during login-information reads, locating by filtered lists or reporting `marketing_plugin_unavailable` after reads end. Read failures do not wait: processing directly by filtered lists (targeted plugins hidden, reporting unavailable; unmarked plugins opening normally), avoiding jumps hanging until timeouts.

```text
credentials(oauth:active_provider) ─ oauthService.getActiveProvider ─ useOAuth()
        ▲                                   activeProvider / loadingProviders / activeProviderReadFailed
  Login / logout / account switches                                     │ derived, not separately stored
        │                                                         ▼
  store.user / oauthSuccessSeq changes           resolvePluginLoginRegion → cn | global | none | unknown
        └─→ Store pages call refreshProviders                          │
                                                                  ▼
                               Store browse lists = buildStoreItems ∩ isPluginVisibleForLoginRegion
                               Marketing jumps: wait while reading, process by filtered lists after reads end (including failures)
```

- Regions derive only from `useOAuth` read states as sole data sources without separate caching. Store pages subscribe to `store.user` identities and `oauthSuccessSeq`, rereading `activeProvider` on changes; no timeouts or polling.
- Filtering scope: all store-browse lists (public/community/personal segments, Featured, category sections, UI capability zones, search), plus store pages' details and marketing-jump locations. Hidden plugins equal nonexistent in stores.
- Installed plugins unaffected: entries installed (`installed` true or with runtime information `info`) display normally in browse lists; "Manage installed" views do not filter, still viewing, enabling/disabling, configuring, updating, and uninstalling.
- Not restricting installation or running, only display. Sessions' plugin recommendation cards and Side Pane interface recommendations use their own recommendation configurations, outside this section.
- Not handling old clients: old clients do not recognize `regions`, displaying all as-is. Marketplace repositories' publishing and validation are outside this section.

### Wire Type Propagation

Listing fields pass through from adapter parsing layers (`PluginMarketplaceEntry`):

- `AvailablePluginSummary` / `InstalledPluginSummary` (overview) and `PixCodePluginInfo` (plugins/list) add optional listing fields (displayName/icon/category/author/homepage/ privacyPolicy/termsOfService/heroImage/examplePrompts).
- `PluginsOverviewResult` marketplace records add `featured?: string[]`.
- **Manifest fallback**: CLI sides, when plugin root directories are obtainable (installed/built-in/describe resolved), also carry plugin.json's `author` / `homepage`; UI display **listing first, manifest fallback** (ADR-0001). Uninstalled undescribed personal candidates have no fallback values, omitted normally.

### Data Flow

```mermaid
sequenceDiagram
    participant UI as Store Page (renderer)
    participant Store as pluginManagementStore
    participant Svc as pixcodeAgentService
    participant Boot as bootstrap handlers
    participant Ad as adapters
    participant CDN as pixcode.uthakkan.in

    UI->>Store: Enter page
    Store->>Svc: getPluginsOverview()
    Svc->>Boot: plugins/overview
    Boot->>Ad: Read known_marketplaces + each marketplace's marketplace.json
    Ad-->>Boot: Catalog (including listing fields, featured)
    Boot-->>Store: marketplaces / availablePlugins / installedPlugins
    Store-->>UI: Public (official catalog) / Personal (rest) bucketed rendering

    UI->>Svc: Click "Install" installPlugin(name, marketplace)
    Svc->>Boot: plugins/install
    Boot->>Ad: resolvePluginSourceRoot
    Ad->>CDN: Download plugin.zip (sha256 verification, safe extraction)
    Ad-->>Boot: Cache + installed_plugins.json
    Boot-->>UI: Progress/completion (existing operation flows)

    UI->>Svc: Open uninstalled candidates' details describePlugin()
    Svc->>Boot: plugins/describe (following V1 protocols)
    Boot-->>UI: Components "Name + Description" / diagnostic degradation
```

Public/community/personal bucketing rules: official marketplaces distinguish public from community by publication entries' `publisherType`, defaulting public; the rest (including `claude-plugins-official`, `inline`, user-added) → personal.

## Degradation Matrix

| Missing                                                   | List pages                                                                        | Detail pages                                                                             |
| --------------------------------------------------------- | --------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------- |
| `icon`                                                    | `bg-surface` rounded-square containers + neutral Blocks default icons, borderless | Same as left (64px, following detail pages' rounding)                                    |
| `displayName`                                             | Fall back to `name` slugs                                                         | Same as left                                                                             |
| `heroImage`                                               | —                                                                                 | No images; with prompts pure capsule lists, otherwise whole zones unrendered             |
| `examplePrompts`                                          | —                                                                                 | Hero retains banner images only; without heroImage too whole zones unrendered            |
| `category`                                                | Enter "Other" sections                                                            | Information zones' category rows omitted                                                 |
| `homepage` / `privacyPolicy` / `termsOfService`           | —                                                                                 | Corresponding information rows omitted (only after manifest fallback still absent)       |
| `author`                                                  | —                                                                                 | Developer rows: listing → manifest → omitted                                             |
| `requiresPaidPlan` (missing or non-`true`)                | No Coding Plan badges at card titles' right                                       | No Coding Plan badges at detail titles' right                                            |
| `regions` (missing, non-array, or no recognizable values) | All login regions display                                                         | Same as left                                                                             |
| `featured` empty/missing                                  | Public segments without Featured zones, directly category sections                | —                                                                                        |
| Image loading failures                                    | Same as missing (avatar fallback), no broken images                               | Same as left; hero load failures treat whole zones as imageless                          |
| describe failures/timeouts                                | —                                                                                 | Component zones fall back to componentTypes labels + honest prompts (following V1 rules) |

## Manage Installed View

Existing Installed tabs' management capabilities wholly migrate in without function reduction:

- One row per plugin: icons + display names + versions + source badges + update badges + plugin-level enable/disable switches + "…" menus. Update badges are "Update available" badges (same components as cards), immediately following display names; with updates, inline "Update" buttons additionally before row-end "…" menus; menus only enable/pause and uninstall.
- Ordinary plugin rows clicked → details; UI plugin rows clicked → open. Independent detail entries retain configuration and inheritance restoration; uninstallation has global-impact confirmations; updates completable inline or on detail pages.
- First-time defaults global, retaining specific-project switching. In-marketplace round trips retain scopes; project overrides modify neither global defaults nor other projects.
- Top: enable-state filters (All/Enabled/Disabled), check updates (all), SSH remote-sync entries (existing RemotePluginSyncDialog incorporated here).
- One-click update all: "Installed" group titles' right action areas show "Update all (N)" when updatable plugins exist (same badge caliber: installed, non-orphaned, `updateStatus` `update-available` / `version-changed`). Clicking serially calls single-plugin updates in list order (reusing `plugins/update`, no new protocols); single failures do not interrupt, continuing subsequent plugins. Batch scopes are unaffected by search filtering; entries hang on "Installed" group headers, hiding when searches hide those groups without matches. Before each round read stores' current states: plugins already updated inline or updating (`activeOperations` has same-plugin updates) skip; plugin contexts (workspace / authority / configScope) differing from click times, service/store instances replaced, connections unavailable, or management views unmounted abort. Issued requests may complete but do not count toward the one completing during switches nor start next items; even switching back to original contexts cannot resume old batches. Batch ends refresh no extra (each single-plugin update already reloads by current contexts). Toast summaries: all-success reports success counts; with failures reports success counts, failure counts, and failed plugin names; aborts report "Aborted" and updated counts. During execution or any plugin updating, buttons disable showing in-progress. Failed plugins retain old versions and pending-update entries; successful plugins exit pending-update sets; buttons disappear only after all retries succeed.

## i18n and Themes

- All new copy enters `packages/ui/src/i18n/locales/{en-US,zh-CN}.ts` (`settings.plugins.*` namespaces continuing), zero hardcoding.
- Listings' `*_i18n` fields resolve by current locale; category display names maintain known mapping tables, unknown as-is.
- Light/dark themes (PixCode Light/Dark) both need verification; hero gradients and capsules are image/translucent overlays not depending on hardcoded colors (ADR-0002: store pages' whitespace and visual scales may deviate from DESIGN.md restraint rules, but semantic tokens and accessibility are not exempt).

## Acceptance Checklist

List pages:

- [ ] Settings → Plugins present store pages: titles and top-bar actions (including plugin-management entries) on one row without subtitles; public/community/personal segments and search boxes on one row; card-flow visuals match design drafts (spacing/font sizes/rounding/two-column grids).
- [ ] Unified "Plugin Management" entries enter in-marketplace management; "Browse all plugins" returns retaining searches and segments.
- [ ] Public segments contain only official marketplaces' officially maintained plugins; community segments contain their community-maintained plugins; Featured, UI zones, and use categories all scope to current segments, zones fully displayed by default supporting manual folding.
- [ ] Personal segments group by user-added marketplaces (including compatible marketplaces and inline); sources' self-declarations do not enter public or community.
- [ ] Searches scope to current segments, clearing restores; switching to UI full lists and returning retains conditions.
- [ ] Cards: uninstalled show "Install" (including in-progress/cancel states), installed show "…" (enable/pause, uninstall); uninstallation has global-impact confirmations.
- [ ] Updatable: card titles' "Update available" badges + inline "Update" capsules, manage-installed views' inline badges and buttons appear simultaneously; without updates or for orphaned plugins none of the three appear.
- [ ] Update all: with updatable plugins "Update all (N)" appears at "Installed" titles' right; clicking serially updates all updatable plugins; failures do not interrupt with summary prompts; without updatable plugins buttons do not appear.
- [ ] Top bars: refresh triggers all-marketplace updates; gears open marketplace source management (update/validate/delete); "Add" menus contain plugin creation and marketplace addition, with github/git/URL/local paths and drag-drop following original capabilities.
- [ ] Catalog auto-refresh: entering store pages auto-refreshes official marketplaces and only official marketplaces; reentering within 10 minutes does not refresh again; reentering after refresh failures or in flight does not reinitiate; manual refreshes are unaffected by throttling (PLM-LC-018/019).
- [ ] Uninstalled built-in plugins appear in public segments restorable for installation.
- [ ] Targeted display by login region: `zai` logins cannot see `cn`-only plugins; `zai_cn`/`account-provider` logins cannot see `global`-only plugins; unmarked plugins and logged-out show all; during login-information reads or read failures hide only `regions`-carrying plugins; installed plugins unaffected (PLM-REGION-001, `plugins/marketplace/plugin-store-login-region.test.ts`).
- [ ] Catalog auto-refresh: refreshes only expired PixCode official catalogs; reentering within ten minutes or after failures does not reinitiate; manual refreshes bypass throttling (PLM-LC-018/019).

Detail pages:

- [ ] Header icons/display names/descriptions with top-right actions (installed = "…" + "Open" (session-right marketplaces' UI plugins only) or "Try now", uninstalled = "Install" primary buttons).
- [ ] "Try now" prefills canonical Plugin mentions only; example-prompt capsules prefill mention + prompt; neither auto-sends, uninstalled still showing installation entries only.
- [ ] Hero/prompts/information rows render per degradation matrices without broken images, empty sections, or fabricated fields.
- [ ] Component sections render names+descriptions by MCP Servers/Skills/Commands/Subagents/Hooks without per-item switches; uninstalled candidates use `plugins/describe` (loading→content, honest failure degradation, second opens cached).
- [ ] Information zones: Developer/Category/Version/Website/Privacy Policy/Terms of Service, listing first manifest fallback, external links via system browsers https only.
- [ ] Personal-source plugins degrade naturally in the same layouts without official-exclusive sections' empty shells.

Management views and cross-cutting:

- [ ] Management views retain global/project scopes, plugin-level enable/disable, configuration overrides and inheritance restoration, update badges, uninstallation, state filters, update checks, SSH remote-sync entries.
- [ ] Chinese/English complete, light/dark themes unbroken, narrow viewports (web/mobile widths) layouts non-overflowing: card flows degrade to single columns, detail pages single-column adaptive.
- [ ] CDP screenshot checks cover: list pages (public/community/personal/search states/fold-expand), detail pages (full listing and degradation states), management views.

## 2026-09-16 Add Menu

Top-bar New becomes "Add ▾", menus containing only "Create Plugin" and "Add Plugin Marketplace", covering desktop/mobile and Chinese/English, light/dark themes. This section replaces old specifications' "New opens marketplace-source addition only" restrictions; creation enters new drafts via built-in plugin-creator Skill references. Adding marketplaces continues reusing existing dialogs. See [Plugin Creation Entry](plugin-creator.md).

### Missing Configuration Records and Store Catalogs (2026-09-17)

After plugins split/delist, `plugins.enabledPlugins` or `plugins.options` may still hold old IDs. Agents retain `source: missing` / `packageStatus: missing` records as User/Workspace configuration diagnostic data; those configuration records themselves do not prove plugins installable. Stores construct entries only from availablePlugins, restorableBuiltins, or actually discovered plugin packages: missing-package records without catalog/restoration sources generate no product cards, search results, or installation entries. Missing-package plugins with catalog sources remain installable; restorable built-in entries and actually installed orphaned plugins keep original behavior. This projection deletes no user configurations, caches, or installation records, applying to desktop and mobile Web's shared store implementations.

Chains: user configurations → Agent missing-package diagnostics → protocols retain diagnostic data; store joins first retain catalog/restoration entries, then supplement only real packages. Regression scenario: `PLM-MISSING-CONFIG`, see lifecycle case catalogs and coverage matrices.

### Document Plugin Default Ordering (2026-09-17)

Official complete IDs `pdf`, `presentations`, `spreadsheets`, `documents` (all from `pixcode-plugins-official`) order PDF → PPT → Excel → Word in management pages' preset groups' first four. Missing plugins skip; disabling does not affect ordering; personal sources' same-name plugins do not top; 2026-10-11 removed marketplaces' installed icon strips. Public categories and reference pickers reusing their ordering default to the above order first within same categories; server-side explicit category/plugin ordering still takes priority, other rules unchanged. Desktop/mobile, Chinese/English, and light/dark themes use the same order. Ordering changes display only, not installation, enable/disable, configuration, or original arrays.

### Concurrent Operations' Busy States

Plugin management stores hold independent in-flight entries per call. Continuously installing different plugins, all incomplete plugins show "Installing" disabling repeat clicks; backend queueing also counts as installing. One operation succeeding or failing ends only its own busy state. Switching projects, Sources, or configuration layers clears old views' in-flight projections; old calls returning cannot clear new contexts' same-name operations. Installation and refresh follow existing service chains without new queues, timers, or polling.
