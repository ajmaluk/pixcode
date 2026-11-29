# Official plugin for the first time seed simultaneous blocking CLI Event Loop

Status: needs-triage

## phenomena

New HOME(First installation, CLI Change in official plugin version, as a result of the upgrade E2E I'm not sure if I'm going to be able to do this. CLI Seed all official plugin caches (approximately 1100 files, 100 MB) are seen at the time of the first pixmap. 2026-10-30 in Windows

| scene                                                          | Time-consuming |
| -------------------------------------------------------------- | -------------- |
| Cold HOME First time `workspace/readPresentation`              | 8–15 s         |
| Second meeting of the same process `listProtocolSlashCommands` | ~0.8 s         |
| `pixcode plugin list`(Cooling) HOMEHam CLI ♪ Started ♪         | 13.5 s         |
| `pixcode plugin list`(Caches are in place, en) CLI ♪ Started ♪ | 4.2 s          |

## Genesis.

- CPU protocol call chain: `listProtocolSlashCommands` → `resolvePixCodePlugins` → `resolveOfficialPluginRoots` → `seedBundledOfficialPlugins` → `withOfficialPluginSeedLock`, where `writeFileSync`/`close` Approximately 6.9 s.
- ♪ Seed the whole time ♪ CLI Synchronize event cycle (`apps/pixcode-cli/packages/bootstrap/src/app/bundled-plugins.ts`). They arrived at the same time. `session/create` The first message from the user is waiting for 8-15 s only after the end of the sighting.
- mac/linux Not known. The relevant initial use in CI failed only in Windows, presumably because of the slowness (unverified) of writing of Windows small files.

## To be decided

seed whether to move the requested path (e.g., step-by-step writing, start-up backstage, seed, or seed individual plugins as required), needed CLI The person in charge of the design. E2E The side has been used to preheating the expenses with the template. See [conversation-session-automatic-e2e-ci.md"Official plugin cache preheat."](../../testing/conversation-session-automatic-e2e-ci.md#official-plugin-cache-preheat).
