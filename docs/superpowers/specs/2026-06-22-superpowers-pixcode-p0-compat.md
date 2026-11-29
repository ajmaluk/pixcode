# Superpowers PixCode P0 Compatibility Norms

## Background

PixCode Supported embedded plugins, Claude/Codex Discoveries, plug-ins, Skill Tools and Agent Subagent tools, but Superpowers still has two types of P0 compatibility gaps:

- Superpowers Document and Test Press `superpowers:<skill>` Call for skills, PixCode I'm not going to be naked, anent runtime. `skill.name` Accurate matching, resulting in `superpowers:test-driven-development` . The name is not loaded.
- The Superpowers. `SessionStart` Bootstep will inject. `using-superpowers`, but its skill document is from Claude Code Ecology and will be quoted directly `Task` Waiting for Claude Code PixCode The translation of a toolname cannot be done by adding text to Superpowers Hook, but must be structured to the tool register and the Hook Matcher level.

The goal is to have the Superpowers and `.claude-plugin` The blood of the form Superpowers reaches at least: skills can be pressed when enabled `superpowers:*` Load, Bootstream effective, as mentioned in Claude Code plugin document `Task` subagent schedule enabled PixCode Direct implementation of tools.

## Skill Alias Rules

When skill root comes from `source: "plugin"` I don't think so. PixCode Agent runtime has to reverse plugin names from the root and generate a full range of options for each skill:

```text
<plugin manifest name>:<skill frontmatter name>
```

For example, in Superpowers plugins `skills/test-driven-development/SKILL.md`:

- The name is still nudity. `test-driven-development`, keep the existing compatibility.
- Qualified name `superpowers:test-driven-development`, is exposed to the model as a recommended call name.

Manifest search sequence is compatible with plugin discovery:

1. `.pixcode-plugin/plugin.json`
2. `.claude-plugin/plugin.json`
3. `.codex-plugin/plugin.json`
4. `.cursor-plugin/plugin.json`

Search for limited trace to parent directory starting from skill root, overwrite standard `plugin/skills/<skill>/SKILL.md` With custom skills subdirectories. Manifest Unreadable or Unlawful `name` , does not block the skill loading, just does not generate qualified arias.

Skill Loading must accept both nudity and qualified name. Skill The context list should give priority to displaying a qualified name and indicate that the nudity name is still loaded, avoiding the use of the non-existent nudity/prefixed mixed name after the model sees the Superpowers document.

## Subagent Skill Filter

Customise subagent profile if `skills` White list, filter logic must identify both nudity and qualified name. Otherwise write `superpowers:*` When a precise skill name is given, the father runstime can load, and the son runstime will be rejected by the white list.

## Claude Code Tool Compatibility

PixCode The user should not be asked to rewrite the skill document from the external Claude plugin or `hooks/session-start`. Compatible layer in tool register and hook matcher:

- `Task` Registered as Claude Code Compatible Tool Name, Bottom Mandate PixCode Existing `Agent` subagent handler.`Task` and `Agent` Use the same input/output schema, permission capability, outcome budget and backstage tasks to restore semantics.
- When runtime is not configured subagent port, `Agent` and `Task` None of them should be exposed; When an agent rantime is forbidden to repatriate, `Agent` and `Task` It must be filtered.
- Tool hook stdin still writes down the actual toolname and avoids the appearance of a false toolname in the trajectory; hoo-hoo-hoo! `Agent` Call should hit the hit. `Task`,`Task` Call should hit the hit, mater. `Agent`.
- `ApplyPatch` If re-enabled, look monitor compatible with Claude Code `Write` / `Edit` But it's not gonna change the actual thing. toolName.

Therefore, Superpowers `SessionStart` Hook, output is only for feeding itself. `using-superpowers` Context; PixCode No additional tool map text for Superpowers. Other `.claude-plugin` It's the same compatible layer that can be used.

Subagent compatible full boundary `docs/subagent-compatibility.md`.

## SessionStart Bootstrap Authentication

After having enabled Superpowers, `SessionStart` ♪ HOOK IN ♪ `startup|clear|compact` The match shall be made by:

- Pass. `CLAUDE_PLUGIN_ROOT` / `PIXCODE_PLUGIN_ROOT` Execute plug-ins.
- Parsing `hookSpecificOutput.additionalContext`, top-level `additionalContext` Or Cursor style `additional_context`.
- Will `using-superpowers` Injecting current turn `hook_context` system reminder.

`resume` Not in Superpowers default matcher, unless plugin future statement corresponds to monitorer.

## Authentication requirements

- It's not like you're gonna be able to do that. `.claude-plugin/plugin.json` Export `superpowers:*` alias.
- `Skill(skill="superpowers:test-driven-development")` It can load matching skills.
- Skills Context Presentation `superpowers:*`.
- The white list of subagent skills identifies qualified arias.
- `Task` Tools to be used as Claude Code compatible arias schedule PixCode subagent.
- `Task` and `Agent` ................................................................................................................................ toolName.
- Superpowers `SessionStart` Additional context no more Superpowers special PixCode tool mapping.
- `pnpm typecheck`
- `pnpm lint`
