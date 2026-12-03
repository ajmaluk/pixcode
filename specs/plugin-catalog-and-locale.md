# Plugin Catalog Metadata and UI Locale Consistency

## Background

Two regressions made the bundled catalog and the effective UI language disagree with the product surface:

1. The bundled official catalog contains 20 seed entries, but `node-repl-host` is a runtime
   host shared by Browser Use and Computer Use: it has no skill and no marketplace listing.
   The Settings plugin page filters plugins by `isUserFacingPlugin` and the marketplace
   summary subtracts Node Repl Host from the official count, so the user-visible surface
   correctly shows 19. Counting all seed entries made the page claim 20 while listing 19;
   exposing the host would let users disable a dependency of Browser Use and Computer Use.
2. A saved `locale` could remain `zh-CN` (or another non-English locale) while the shipped `zh-CN` copy table is English. The UI therefore rendered English chrome but formatted `Intl` dates with the saved locale (for example `12月1日`), and the Language selector still offered languages this build cannot render.

## Product Rules

### Official plugin catalog

- The bundled official catalog has exactly 20 seed entries. Nineteen are user-facing and
  carry a marketplace `listing`.
- `node-repl-host` stays in the official manifest so Browser Use and Computer Use can
  discover, install, and enable it, but it has no skill, no `listing`, and is not
  user-enableable. It is the Node.js REPL host for those plugins, not a standalone tool.
- Each office plugin (`Documents`, `PDF`, `Presentations`, `Spreadsheets`) has its own accurate description derived from its production skills. Descriptions must not be copied across formats.
- The official marketplace plugin count equals the number of listed official entries (19).
  The Settings plugin page, the plugin store, and the marketplace summary all agree on 19
  visible built-ins.
- `isUserFacingPlugin` excludes only the official `node-repl-host` ID. `isPluginStoreVisible`
  remains the retirement rule. The settings/protocol projections apply the user-facing filter;
  custom marketplaces count all their declared entries.

### UI locale

- `SUPPORTED_UI_LOCALES` in `@pixcode/shared` is the single source of truth for languages this build can render. In the current English-only build it contains only `en-US`.
- Saved or system languages outside `SUPPORTED_UI_LOCALES` (`zh-CN`, `ja-JP`, `ko-KR`, `ru-RU`) normalize to `en-US` at the locale boundary: settings parsing, persisted-locale resolution, system-language resolution, and the i18n provider.
- The effective UI `locale` and every `Intl` date/number format derive from the same normalized value. English chrome and English dates are always paired.
- Language selectors (General settings, sidebar menu, and the exported locale switcher) render options from `SUPPORTED_UI_LOCALES`, plus the existing `system` preference. They must never offer a language whose copy renders English.
- Persisted old values remain parseable for downgrade compatibility; normalization happens before rendering and before the next settings write.

## State Owners

| State                                     | Owner                                                                                                        | Rule                                                                                               |
| ----------------------------------------- | ------------------------------------------------------------------------------------------------------------ | -------------------------------------------------------------------------------------------------- |
| Bundled plugin catalog metadata           | `apps/pixcode-cli/packages/bootstrap/src/app/official-plugin-definitions.ts` (`OFFICIAL_PLUGIN_DEFINITIONS`) | Definitions are the only catalog seed. Marketplace entries and listing fallbacks derive from them. |
| Marketplace count and overview projection | `apps/pixcode-cli/packages/bootstrap/src/plugins.ts` (`getPixCodePluginsOverview`)                           | Counts declared entries, excluding the official `node-repl-host` seed entry.                       |
| Plugin visibility                         | `@pixcode/shared` (`isUserFacingPlugin`, `isPluginStoreVisible`, `isDiscoverableOfficialPlugin`)             | Excludes the official host seed; retirement rule still applies.                                    |
| Supported UI languages                    | `@pixcode/shared` (`SUPPORTED_UI_LOCALES`, `normalizeUiLocale`)                                              | One list drives rendering, settings schema, and selector options.                                  |
| Effective locale                          | `packages/ui/src/i18n/IntlProvider.tsx`                                                                      | Normalizes preference, stored, settings, system, and broadcast values before exposing `locale`.    |
| Persisted locale fields                   | `@pixcode/shared` (`toPersistedSettingsLocaleFields`) and settings service                                   | Writes normalized `uiLocale` / `uiLocalePreference`; legacy fields stay downgrade-safe.            |

## Interfaces

```ts
// @pixcode/shared
export const SUPPORTED_UI_LOCALES: readonly Locale[];
export type SupportedUiLocale;
export function isSupportedUiLocale(value: unknown): value is SupportedUiLocale;
export function normalizeUiLocale(locale: Locale | null | undefined): SupportedUiLocale;
export function normalizeUiLocalePreference(
  preference: LocalePreference | null | undefined,
): "system" | SupportedUiLocale;
```

`OfficialPluginDefinition.listing` remains the catalog metadata contract. No new plugin enablement interface is introduced.

## Acceptance Scenarios

1. `OFFICIAL_PLUGIN_DEFINITIONS` contains 20 entries; 19 have a non-empty `listing` with a
   display name and description, and `node-repl-host` has no `listing`.
2. Node Repl Host remains enabled by default and resolvable as a seed plugin, but it is not
   user-enableable and never appears in settings projections or `pixcode plugins list`. CLI
   `enable`/`disable`/`uninstall` for it exit non-zero; `disable --all` skips it.
3. The four office plugins expose four distinct, non-empty descriptions.
4. The official marketplace summary reports `pluginCount: 19`; `plugins/list` and all three
   `plugins/overview` plugin arrays exclude Node Repl Host and its host MCP name. The CLI
   reports `Plugins (19)`.
5. With a saved `zh-CN`, `ja-JP`, `ko-KR`, or `ru-RU` locale, the app exposes `en-US`: chrome and `Intl` dates are English, and the General settings selector shows only `System default` and `English`.
6. A saved `en-US` preference is preserved, and `system` continues to follow the OS conceptually while resolving to `en-US` in this build.
7. Manual acceptance when the UI harness is unavailable: open Settings → General on a profile whose `setting.json` has `uiLocale: "zh-CN"`, confirm the selector reads English, the effective locale is `en-US`, and a date such as the sidebar timeline renders `Dec 1` rather than `12月1日`. Open Settings → Plugins and confirm the Built-in group shows 19 entries and does not list Node Repl Host; `pixcode plugins list` prints the same 19.
