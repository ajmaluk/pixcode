# Interface Language (UI Locales)

> English-only distribution note (2026-12): this build renders English only.
> `SUPPORTED_UI_LOCALES` in `packages/shared/src/locale.ts` is the selectable set and currently
> contains only `en-US`. `normalizeUiLocale` / `normalizeUiLocalePreference` map saved or system
> values to that boundary. `SUPPORTED_LOCALES` remains the legacy parse set for downgrade
> compatibility and for the persistence table below; it is not the selector set.

## Supported language

| Locale  | This name (menu display) | Documentary                             |
| ------- | ------------------------ | --------------------------------------- |
| `zh-CN` | C_lose                   | `packages/ui/src/i18n/locales/zh-CN.ts` |
| `en-US` | English                  | `packages/ui/src/i18n/locales/en-US.ts` |
| `ja-JP` | Japanese                 | `packages/ui/src/i18n/locales/ja-JP.ts` |
| `ru-RU` | Русский                  | `packages/ui/src/i18n/locales/ru-RU.ts` |
| `ko-KR` | 한국어                   | `packages/ui/src/i18n/locales/ko-KR.ts` |

The only source of fact:`packages/shared/src/protocol.ts` It's... `SUPPORTED_LOCALES`(`Locale` The type is derived from it. This list of names `LOCALE_NATIVE_NAMES` with the auxiliary function in `packages/shared/src/locale.ts`. Sets page language bottom-down, sidebar personal menus `Interface Language ' and `LocaleSwitcher`Press both`SUPPORTED_LOCALES` Render, options show the name, not translated in the interface language. Cell phone Web remote overrides the same setup page component.

## Following system

`resolveLocaleFromLanguageTag(tag)`:`zh*`→`zh-CN`,`ja*`→`ja-JP`,`ru*`→`ru-RU`,`ko*`→`ko-KR`, Other and Empty Values`en-US`. Main(`resolveSystemApplicationLocale`), Renderer(`navigator.language`And Error Boundary uses it, and doesn't write anymore. `startsWith("zh")`.

## Backup strategy

1. Spoken:`ja-JP`/`ru-RU`/`ko-KR` Merge to `{ ...enUS, ...<locale> }`(`i18n/localeMessages.ts`), missing key display in English, not showing key.`zh-CN`,`en-US` It's a complete table.
2. It's only for Chinese and English. `toZhOrEnLocale(locale)`Chinese for Chinese, other for English. Applicable to: official network/reward/coding Plan Webview, community links, shared site paths, Provider Template Name, Inline Skill Description, marketing of content rendering, hair description, robotic messages, cell phone delivery, Main raw menu/about/Finder/Right-key menu/ log export tips, official versions of requests for secure interface language.
3. Untranslated content: logs, protocol values, commands, error codes, Chinese and English content returned from service. No new key for new language.

## X-Client-Language

Rule: Send to PixCode/account The request of the provider service,`X-Client-Language` Equals the current interface language BCP-47 Value (if `ja-JP`) with the immediate effect of the subsequent request; You can't downgrade to Chinese and English first. I'll see you on the line. [PixCode Endpoint Client Language Header](../pixcode-endpoint-client-language-header.md).

## setting.json Storage format compatible with downgrade

Questionv3.17.x An earlier version of the setup, the schema is `locale: z.enum(["zh-CN","en-US"])`, `localePreference: z.enum(["system","zh-CN","en-US"])`No, I don't. `.catch`. Read `ja-JP` When New Value `appSettingsSchema.safeParse` It's a failure.`settingService` Return the entire ** set** as default; Any later version of the old version `update()`(Reconfiguration, window size, latest item, etc.) The disk is combined at the default value, and all the settings on the disk are lost. Downgraded, or test version/official version shared `~/.pixcode/v2/setting.json` It's always triggered.

Storage Format (Unified by `packages/shared/src/locale.ts` function reading and writing, not handwritten elsewhere:

| Fields               | Contents                                                                   | Who read it?       |
| -------------------- | -------------------------------------------------------------------------- | ------------------ |
| `locale`             | `toZhOrEnLocale(real language)`Just... `zh-CN`/`en-US`                     | Old version        |
| `localePreference`   | `system`/`zh-CN`/`en-US` (b) Writing;`ja-JP`/`ru-RU`/`ko-KR` Write `en-US` | Old version        |
| `uiLocale`           | True interface language (e.g. `ja-JP`)                                     | New Version Prefer |
| `uiLocalePreference` | True interface language preference (%1)`system` or specific language)      | New Version Prefer |

- Write:`settingService` Use the disk for writing `toPersistedSettingsLocaleFields(settings)` Overwrites these four fields. Prefer to downgrade `en-US` And not... `system`:`en-US` and `locale` The downgrading is consistent and is the language of the new language; Reduce to `system` The old version of the time Chinese system shows Chinese, further away from the user's intention to "select a non-Chinese language".
- Read:`appSettingsSchema` \_Other Organiser`applyPersistedUiLocaleFields`) `resolvePersistedUiLocale` / `resolvePersistedUiLocalePreference` Merges new fields back to memory `locale` / `localePreference`; New fields are accepted only if they are " downgraded to equal old fields ", otherwise the old fields are the same (old fields have been manually modified or modified by writers who recognize only old fields). Memory `AppSettings` No new fields, no new fields.`locale` It's always the real language, so... X-Client-Language,`PIXCODE_CLIENT_LANGUAGE`The consumer side, telemetry, host bottom, and so on, is not aware of the transformation.
- Read raw directly JSON \_Other Organiser`desktopApplicationLocaleBootstrap.ts`) Use `resolvePersistedUiLocale`; All other reading settings pass `settingService` / `appSettingsSchema`.
- Top level of the old schema version `z.object` Default strip (none) `.strict()` / `.passthrough()`) read the new field correctly, but it loses the new field when writing the disc: downgraded and then upgraded and the interface language returns the downgraded value of the old field (e. g. `en-US`) The other settings are not lost.
- The internal version of the development period used to... `ja-JP`, and when the old field is written directly: the new version will be recognized as usual;`shouldPersistSettingsMigrations` The old field was detected with values not known to the old version (`hasLegacyIncompatiblePersistedLocale`Moves the disc to a new format immediately.
- Rendering Process localStorage `pixcode-locale-preference` Could be saved. `ja-JP`; The unknown value is verified and ignored when the old version is read, without prejudice to the settings.
- E2E:`settings/general/settings-client-language-header.test.ts` It's... CLH-03/04/05 Acclaims the drop-down format and cold start-up request language.

## Steps to add a new language

1. `SUPPORTED_LOCALES` Add locale;`LOCALE_NATIVE_NAMES`,`LocaleSwitcher`. A short tab is added.
2. `resolveLocaleFromLanguageTag` The main language prefix map.
3. New `packages/ui/src/i18n/locales/<locale>.ts`(Translator only) `en-US.ts` Already key, hold `{name}` Placeholder Unanimously), in `i18n/localeMessages.ts` Here. `{ ...enUS, ...new table }` Registration.
4. Run! `pnpm typecheck`: All `Record<Locale, …>` We'll make mistakes, we'll make a decision on the content or change it. `toZhOrEnLocale`.
5. Check the beginning of this week.`project-sidebar/timelineDates.ts`It's common practice in other areas.
6. Run! E2E `settings/general/settings-client-language-header.test.ts`.

## Known Limits

- Interface language does not determine Agent(`apps/pixcode-cli`) The language of response. The response language is a stand-alone setup in Behavior and Tools. [Agent Reply Language](agent-reply-language.md). Agent The language of the head of the request appears above X-Client-Language.
- Decline to an old version of the interface language is shown as a C/E downgraded value; The old version will be discarded. `uiLocale`This upgrade will require the re-selection of the Japanese/Russian/Korean language (see downscaling compatibility above).
