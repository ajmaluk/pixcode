# Skill/Command availability override (config.json)

## Target

Allows disabling a single skill or custom command by **absolute path** through `config.json`. Disabled items are directly eliminated during the discovery phase.
The "real available" set seen by the agent is the filtered result.

## Configuration format

key is the absolute path corresponding to the `.md` file (use `SKILL.md` for skills and command `.md` for commands):

```json
{
  "skill": {
    "/Users/me/.pixcode/skills/demo/SKILL.md": { "enable": false }
  },
  "command": {
    "/Users/me/.pixcode/commands/demo.md": { "enable": false }
  }
}
```

Semantics:

- Only entries with explicit `"enable": false` are filtered.
- **Unlisted entries are enabled by default** (`enable` defaults to true).
- Use the unified config pipeline, any scope (user `~/.pixcode/cli/config.json`, project `.pixcode/config.json`, etc.)
  All can be written; multiple scopes are merged according to the path key, and high priority overrides low priority.

## Implement the link

1. **schema** (`packages/adapters/src/config/schema.ts`): `PixCodeConfigFileSchema` added `skill`/
   `command` Two `Record<path, { enable?: boolean }>` fields, `parseConfigFileToRuntimePatch`
   `skillOverrides` / `commandOverrides` mapped to patch.
2. **contracts** (`packages/contracts/src/config/index.ts`): Added `ConfigKey.SkillOverrides="skill"` /
   `CommandOverrides="command"`, `RuntimeConfig.skillOverrides` / `commandOverrides` (default `{}`).
3. **store** (`packages/adapters/src/config/index.ts`, `config-merger.ts`): merge is written to store,
   `getRuntimeConfig` assembles and merges deeply across scopes by key.
4. **adapter filter** (`packages/adapters/src/skills/index.ts`, `commands/index.ts`): new
   `disabledPaths` option, `discoverSkills` / `discoverCommands` will be skipped if hit after parsing. Because `loadSkill` /
   `loadCommand` / inspect both reuse discover, and the filtering is consistent for the entire link.
5. **bootstrap** (`packages/bootstrap/src/skills.ts`, `custom-commands.ts`): from
   `config.skillOverrides` / `commandOverrides` takes out the path set of `enable:false` and passes it to the adapter.

## test

- `packages/adapters/tests/config.test.ts`: JSON `skill`/`command` fields mapped to runtime override.
- `packages/adapters/tests/skills.test.ts`, `commands.test.ts`: `disabledPaths` filters out corresponding items,
  And the disabled item `load*` throws not found.
