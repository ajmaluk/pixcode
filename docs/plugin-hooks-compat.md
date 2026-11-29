# Plugin Hooks Compatibility Specification

## Background

PixCode already supports official plugins, inline plugins, skills, commands, MCP servers, and plugin-level hooks. Existing plugins represented by `superpowers` typically write startup context injection in `hooks/hooks.json`, using shell command hooks, plugin root variables, and `SessionStart` `additionalContext` output.

This specification defines PixCode compatibility boundaries for plugin hooks, aiming to make `.pixcode-plugin/plugin.json` plugins first-class forms while remaining compatible with Claude / Codex plugin manifest discovery order.

## Manifest Discovery Order

Plugin roots look up manifests in this order:

1. `.pixcode-plugin/plugin.json`
2. `.claude-plugin/plugin.json`
3. `.codex-plugin/plugin.json`

`.pixcode-plugin` always takes precedence; when external plugins contain both Claude and Codex manifests, Claude manifests take precedence over Codex manifests. This order reads plugin metadata, skills / commands / MCP / hooks declarations, and plugin ids.

## Hooks Discovery

After plugins enable, PixCode collects plugin hooks during plugin discovery and merges them into runtime hooks:

### Trust Boundaries

- Plugin Hooks share enable/disable state with plugins themselves; after disabling plugins, new sessions no longer inject their Hooks, while settings pages still display declarations read-only.
- Currently enabled third-party marketplace plugins, like official plugins, can execute `command` shell Hooks, with child processes inheriting Agent process environments. This means "enabling plugins" simultaneously grants abilities to execute local commands and read inherited environment variables.
- The current version has no standalone Hook trust switches or per-plugin Hook authorizations. Installation sources, plugin code review, and plugin enable/disable are existing security boundaries; if workspace trust is introduced later, intercept uniformly before runtime injection, without only hiding in settings pages.

- Automatically read the standard location `hooks/hooks.json`.
- Read manifest `hooks` fields as supplements; support relative JSON file paths, inline hooks objects, or arrays of both.
- `hooks/hooks.json` uses `{ "description"?: string, "hooks": { ... } }` wrapper structures.
- Manifest inline hooks directly use `{ "SessionStart": [...] }` structures.
- Standard `hooks/hooks.json` auto-loads; manifests should not repeatedly point to the same file, with repeats recording diagnostics and skipping.
- Load only hook events currently supported by PixCode runtime; unknown events record warnings without blocking plugin loading.

Plugin hooks enter runtimes only after plugins enable. User/project hooks execute first, plugin hooks later. Hook deduplication across different plugins must include plugin roots, avoiding multiple plugins overwriting each other when using `${PIXCODE_PLUGIN_ROOT}` or `${CLAUDE_PLUGIN_ROOT}` templates.

## Hook Types

PixCode retains existing `process` hooks and adds compatible `command` hooks:

- `process`: argv form, `command` is the executable and `args` is the parameter array.
- `command`: shell string form, `command` goes to system shells for execution.

`command` hooks support fields:

- `command: string`
- `timeout?: number`, in seconds, compatible with Claude hook configuration.
- `timeoutMs?: number`, in milliseconds, preferentially used internally by PixCode.
- `statusMessage?: string`
- `async?: boolean`

`async: true` uses fire-and-forget semantics: runtimes continue immediately after starting commands, without reading stdout decisions, so background hooks cannot block, modify tool inputs, or inject context; completions and failures still emit hook lifecycle events.

## Plugin Variables

Plugin hook child processes inject these environment variables:

- `PIXCODE_PLUGIN_ROOT`: current plugin installation root.
- `PIXCODE_PLUGIN_DATA`: current plugin persistent data directory.
- `PIXCODE_PLUGIN_ID`: `<name>@<marketplace>`.
- `PIXCODE_PLUGIN_NAME`: plugin manifest name.

For existing-plugin compatibility, simultaneously inject and replace:

- `CLAUDE_PLUGIN_ROOT`
- `CLAUDE_PLUGIN_DATA`

`${PIXCODE_PLUGIN_ROOT}`, `${PIXCODE_PLUGIN_DATA}`, `${CLAUDE_PLUGIN_ROOT}`, and `${CLAUDE_PLUGIN_DATA}` in command strings replace with corresponding paths before execution. Replacement values come from root / data paths resolved during plugin discovery, without reading user environments.

## Hook stdin Compatibility Fields

PixCode runtime internally continues using camelCase `HookInput` as the main contract; stdin received by plugin hook child processes must additionally carry Claude Marketplace common snake_case aliases, ensuring scripts reading only old fields can run without breaking PixCode's own fields:

| PixCode field    | Claude compatibility alias | Applicable events                                                         | Description                                           |
| ---------------- | -------------------------- | ------------------------------------------------------------------------- | ----------------------------------------------------- |
| `hookEventName`  | `hook_event_name`          | All events                                                                | Existing compatibility field, retained.               |
| `sessionId`      | `session_id`               | All events                                                                | Existing compatibility field, retained.               |
| `toolName`       | `tool_name`                | `PreToolUse` / `PermissionRequest` / `PostToolUse` / `PostToolUseFailure` | Lossless alias.                                       |
| `toolInput`      | `tool_input`               | `PreToolUse` / `PermissionRequest` / `PostToolUse` / `PostToolUseFailure` | Lossless alias, preserving original input structures. |
| `toolCallId`     | `tool_use_id`              | `PreToolUse` / `PermissionRequest` / `PostToolUse` / `PostToolUseFailure` | Lossless alias, using current PixCode tool call ids.  |
| `toolResponse`   | `tool_response`            | `PostToolUse`                                                             | Complete structured output of successful tools.       |
| `isInterrupt`    | `is_interrupt`             | `PostToolUseFailure`                                                      | Marks whether errors came from interruptions.         |
| `transcriptPath` | `transcript_path`          | All events                                                                | Temporary transcript file paths for current sessions. |

`PostToolUse` simultaneously retains PixCode `toolResultPreview`, but Claude-compatible scripts must read complete `tool_response`; previews cannot substitute for complete structured results. `PostToolUseFailure.error` is externally fixed as strings.

## Hook Output

PixCode continues supporting standard `hookSpecificOutput`:

```json
{
  "hookSpecificOutput": {
    "hookEventName": "SessionStart",
    "additionalContext": "..."
  }
}
```

For compatibility with other plugin runtimes, simultaneously accept:

- Top-level `additionalContext`
- Cursor hooks output format `additional_context`

Both fields normalize to current hook events' `additionalContext`, then inject into runtime `hook_context` system reminders.

`SessionStart` `source` values and matcher match values are `startup`, `resume`, `fork`, `clear`, and `compact`:

- `fork`: used when forked child conversations open before first input, then `resume` afterward. Hooks with matchers written only as `startup|resume` do not run then; context copied from parent conversations remains in child conversations.
- `compact`: runs once per compaction (manual, auto, reactive).
- Lifecycle Hook context writes into conversations and replays verbatim after cold recovery. `startup`, `resume`, and `fork` body text identical to the most recent SessionStart context in conversations is not rewritten; `compact` compares only against history retained by compaction. For complete rules, see "Lifecycle Hook Context Persistence" in `apps/pixcode-cli/docs/design/v2/hooks.md`.

## Claude Code Tool Compatibility

When PixCode remains compatible with Claude Code plugins, tool-name conversion must land in structured runtime layers, rather than appending prompt text for individual plugins:

- `Task` exposes as a Claude Code compatible tool name, delegating underlyingly to PixCode `Agent` subagent handlers; both share schemas, permission capabilities, result budgets, and background task semantics.
- Without configured subagent ports, neither `Agent` nor `Task` registers; when subagents prohibit recursive subagents, both `Agent` and `Task` filter from available tool lists.
- `toolName` in tool hook stdin retains actual tool names; hook matchers use compatibility alias matching, with `Agent` hitting `Task` matchers and `Task` hitting `Agent` matchers.
- If `ApplyPatch` re-enables, hook matchers can remain compatible with Claude Code plugins' `Write` / `Edit` matchers, without changing actual toolNames.

For complete subagent compatibility boundaries, see `docs/subagent-compatibility.md`.

## Built-in Superpowers

`superpowers` publishes as an official built-in plugin:

- Uses `.pixcode-plugin/plugin.json` as the main manifest.
- Off by default; injects skills/hooks into runtimes only after explicit user enablement.
- Provides `skills/` and `hooks/hooks.json`.
- `SessionStart` hooks inject `using-superpowers` context on `startup|clear|compact`. They run after every compaction; previous copies have been replaced by summaries, so they usually write another copy, skipping only when retained history already contains identical copies.
- PixCode appends no dedicated tool mappings to Superpowers `SessionStart` output; `Task` / `Agent` compatibility is handled by general tool registration and hook matcher alias layers, so external `.claude-plugin` forms of Superpowers need no original plugin-file modifications.

Superpowers plugin skills simultaneously support bare names and fully qualified aliases. Model context preferentially displays `superpowers:<skill>`, with bare names retained only as compatibility aliases.

Official plugin packaging paths must simultaneously cover CLI SEA and Electron desktop runtime bundles, with management-page and runtime default-enablement policies consistent. Official plugins seeding to user caches must preserve executable bits; executable wrappers/scripts under `hooks/` cannot persist as `0644`, otherwise macOS/Linux reports `permission denied` on direct `SessionStart` execution.

## Verification

After implementation, coverage must include:

- `.pixcode-plugin`, `.claude-plugin`, `.codex-plugin` manifest priorities.
- `hooks/hooks.json` auto-loading.
- Manifest `hooks` file and inline hooks merging.
- `command` hooks executing through shells and receiving PixCode / Claude compatible environment variables.
- `SessionStart` `additionalContext` injection into `hook_context`.
- `Task` tools as Claude Code compatible aliases scheduling PixCode subagents.
- `Agent` / `Task` hook matcher alias interoperability, with hook inputs retaining actual tool names.
- `superpowers` official plugin off by default; exposing skills/hooks after explicit enablement.
- `Skill(skill="superpowers:test-driven-development")` loading Superpowers skills, with bare names still usable.
- Superpowers `SessionStart` no longer injected with dedicated PixCode tool mappings.
- Hook wrappers such as `hooks/run-hook.cmd` in official plugin caches remaining executable.
- `pnpm typecheck`
- `pnpm lint`
