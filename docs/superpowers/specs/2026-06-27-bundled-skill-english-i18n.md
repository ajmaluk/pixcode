# `/` and `$` Panel Internal Skill Central English Description

## Background

PixCode Officially embedded Skill follows through official plugins CLI Pack up. Users found them in the input box mainly through two entry points:

- `/` Panel: Slash Command will also have an open skill as a candidate and insert after the selection `$skill`.
- `$` Panel: Skillment panel directly presents the skill candidate.

Some of the current official descriptions of the skill are in Chinese and some in English. After switching the UI language, `/` and `$` The description of the candidate panel does not follow the language.

## Objective

- Only `/` and `$` The candidate panel provides an official skiller/ English description.
- User-defined skill, third party skill, Agent Runtime Injection and CLI `pixcode skills` The output remains as it is.
- The same locally-based helper by `/` Skill Candidates `$` The Skillment candidate avoids the drift of two files.
- Undecided skill continued to use service returns `description`.

## Non-target

- Do Not Modify `SKILL.md` Text or frontmatter parsing format.
- No change. `@pixcode/protocol`,`@pixcode/contracts`,`ISkillsService` parameter.
- It doesn't affect the presence of the model.
- Do not change the name, path, enable status, sorting or filtering rules.

## Design

Add UI side helper:

- Enter:`name`,`description`,`path`,`scope`Options `pluginName` Current `Locale`.
- Try localizing only when skill judges the official internal plugin: `scope === "plugin"` and `pluginName` is the official internal plugin collection, or path is in the official plugin cache path.
- Press the file. `name` Storage `zh-CN` / `en-US` Two descriptions.
- Fallback: Use original when no current language script `description`; Do not describe using the existing scope fallback.

Access points:

- `packages/ui/src/slashCommandHelpers.ts` It's... `buildSkillSuggestions()` Receive the current locale, generate it in helper `/` Panel skill candidate description.
- `packages/ui/src/mentions/providers/skillsMentionProvider.ts` From `usePixCodeIntl()` Read locale, generate with the same helper `$` Panel skill candidate description with source label.

## Authentication

- Supplementary `slashCommandHelpers` and `skillsMentionProvider` Single measure, overwhelms the official embedded skill description under the Chinese locale.
- Execute as required by warehouse `pnpm typecheck` and `pnpm lint`.
