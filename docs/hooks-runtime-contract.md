# Hooks Runtime Contract

> Status: Implementation Spec
>
> This document is the shared acceptance basis for PixCode's current Hooks implementation, desktop settings page, and automated tests.

## Goals and Boundaries

This phase supports only PixCode's existing 7 events:

- `SessionStart`
- `UserPromptSubmit`
- `PreToolUse`
- `PermissionRequest`
- `PostToolUse`
- `PostToolUseFailure`
- `Stop`

This phase adds no new Hook events. Each supported event must form a complete closed loop: configuration can be loaded, matcher
semantics are clear, stdin is compatible with Claude Code, stdout can affect the corresponding runtime behavior, failures are observable, and there are independent
automated tests.

Persisted Hook types are limited to:

- `process`: `command + args[]`, executed through argv without a shell.
- `command`: a complete shell command, compatible with Claude Marketplace plugins.

This phase does not implement `prompt`, `agent`, `http`, or `callback` persisted configuration, nor `if`, `once`, or
`asyncRewake`. Those fields and new events cannot be written by the UI and cannot be marked as supported in documentation.

## State Ownership

```text
user config + enabled plugin hooks
  -> executable RuntimeConfig
  -> HookRunner

project/workspace Hook declarations
  -> isolated discovery candidate
  -> immutable bundle/declaration digests
  -> rollout gate + managed policy + Trust admission
  -> admitted project registrations or blocked lifecycle

HooksService / conversation projection
  -> Settings → Hooks → Workspace
  -> Runtime-owned review command
  -> atomic Trust mutation / supersede / revoke
```

- Hook execution authority lies only in the `apps/pixcode-cli` Agent runtime.
- The UI and `packages/services` only manage configuration and read-only source display; they do not execute Hooks.
- Each session captures a Hook configuration snapshot at startup. Configuration changes are guaranteed only for new sessions;
  after the settings page saves, an unused deferred draft session must be closed to avoid the next first send continuing to reuse an old snapshot.
- A remote workspace's HooksService must come from the remote service collection. `workspacePath` is used for file
  reads/writes; UI caching and concurrent-request isolation use `workspaceIdentity?.trim() || workspacePath`.

## Configuration Sources and Merging

| Source                           | Runtime execution     | Settings-page editing | Effective rule                                                       |
| -------------------------------- | --------------------- | --------------------- | -------------------------------------------------------------------- |
| `~/.pixcode/cli/config.json`     | Yes                   | Yes                   | User hooks execute first                                             |
| workspace `.pixcode/config.json` | Conditional execution | Yes                   | Executes after rollout is on and exact Trust/policy admission passes |
| Enabled plugin hooks             | Yes                   | No                    | Executes under existing plugin source rules                          |
| `.agents/settings.json`          | No                    | No                    | Read-only display, can be explicitly imported into `.pixcode`        |
| `.claude/settings.json`          | No                    | No                    | Read-only display, can be explicitly imported into `.pixcode`        |

Configuration merging constraints:

1. The runtime executable config directly merges only user and enabled plugin hooks; workspace project hooks remain in an isolated
   immutable snapshot side-channel. Before admission, no executable callback may be created; discovery diagnostics uniformly use
   `config_project_hooks_pending_trust`, and the Runtime blocked reason further distinguishes pending, feature-disabled, policy,
   store failure, and snapshot mismatch.
2. A single trusted configuration source's `hooks.enabled:false` disables only hooks within that source and cannot turn off other sources.
3. Plugin hooks are injected into the runtime only when the plugin is enabled; after a plugin is turned off, new sessions no longer execute them.
4. Each `process` / `command` supports `enabled?: boolean`, defaulting to `true`. The Runner must skip
   `enabled:false` and cannot merely hide or grey it out in the UI.
5. The UI writes `.pixcode` hooks back only to the original user/project files and does not modify plugin, `.agents`, or `.claude` files.
6. Unknown extension fields on a single Hook must round-trip through the settings service and be accepted by the Agent configuration schema; the runtime
   may ignore fields the current version does not recognize and cannot invalidate the whole configuration file for that reason.

Example:

```json
{
  "hooks": {
    "enabled": true,
    "timeoutMs": 60000,
    "maxOutputBytes": 32768,
    "events": {
      "PreToolUse": [
        {
          "matcher": "Write|Edit",
          "hooks": [
            {
              "type": "process",
              "command": "node",
              "args": ["scripts/check-write.mjs"],
              "enabled": true,
              "timeoutMs": 30000
            }
          ]
        }
      ]
    }
  }
}
```

## Matcher Contract

Matcher rules:

- Absent, empty string, and `*`: match all.
- Containing only letters, digits, underscores, and `|`: match by exact name or exact name list.
- Other strings: match as a JavaScript regular expression; an illegal regex does not execute that matcher and records a diagnostic.
- Tool events match `tool_name`, while also being compatible with PixCode aliases such as `Agent` / `Task`.
- `SessionStart` matches `source`.
- `UserPromptSubmit` and `Stop` have no matcher query; even if configuration carries a matcher, that group of hooks executes.

## Claude-Compatible stdin

All Hook stdin is single-line JSON plus a newline, retaining both PixCode camelCase fields and Claude Code
snake_case fields.

Base fields:

- `session_id`
- `transcript_path`
- `cwd`
- `permission_mode`
- `hook_event_name`
- `agent_type` (when present)

Event fields:

| Event                | Required Claude-compatible fields                                        |
| -------------------- | ------------------------------------------------------------------------ |
| `SessionStart`       | `source`, optional `agent_type`, `model`                                 |
| `UserPromptSubmit`   | `prompt`                                                                 |
| `PreToolUse`         | `tool_name`, `tool_input`, `tool_use_id`                                 |
| `PermissionRequest`  | `tool_name`, `tool_input`, optional `permission_suggestions`             |
| `PostToolUse`        | `tool_name`, `tool_input`, `tool_use_id`, complete `tool_response`       |
| `PostToolUseFailure` | `tool_name`, `tool_input`, `tool_use_id`, string `error`, `is_interrupt` |
| `Stop`               | `stop_hook_active`, `last_assistant_message`                             |

`PostToolUse.tool_response` uses the tool handler's complete structured output; `toolResultPreview` continues to be retained as a
PixCode extension field but cannot replace `tool_response`.

`PostToolUse` and `PostToolUseFailure` generally run only one per tool call (when a step after Hook execution throws,
`PostToolUseFailure` runs once more). When a tool result is an error result, `PostToolUseFailure` runs, with the determination the same as tool_result's `is_error`: Bash nonzero exit under command semantics, timeout,
cancellation, or MCP returning `isError: true`. In that case the string `error` is the tool_result body the model sees,
`is_interrupt` is `false`, and there is no `tool_response`. grep, rg, and similar exit 1 do not count as errors. See
"Definition of failure" in `apps/pixcode-cli/docs/design/v2/hooks.md`.

PixCode currently has no Claude JSONL transcript file, so the configured runner creates a temporary
compatible transcript for each Hook: Stop contains at least the last assistant message, and other events provide at least an existing, readable
JSONL file. The temporary directory is cleaned up after the Hook completes.

## stdout, Exit Codes, and Event Effects

stdout rules:

- Empty stdout: success, with no additional effect.
- Non-JSON stdout: success, used only as diagnostics and not injected into model context.
- Valid JSON starting with `{`: validate known fields and consume it.
- Unknown JSON fields are ignored and cannot cause the whole Hook to fail.
- A known field with a type error or an incorrect `hookSpecificOutput.hookEventName`: that Hook fails; failure is isolated from other Hooks.

Exit-code rules:

- `0`: success and parse stdout.
- `2`: request blocking; for blockable events it produces the corresponding block/deny, and Stop produces one more round of feedback.
- Other nonzero values: a recoverable Hook failure that does not crash the whole turn.

Text the model sees when `PreToolUse` denies (the tool_result body, without adding `<tool_use_error>`, 2026-11-14):

- A JSON deny with `permissionDecisionReason`: use it unchanged.
- A JSON deny or `continue:false` without a reason: `Hook PreToolUse:<Tool> denied this tool` (formerly `Blocked by PreToolUse hook`).
- Exit code `2`: `PreToolUse:<Tool> hook error: [command hidden]: <stderr>`; when stderr is empty, write `No stderr output` and no longer use stdout;
  a plugin Hook adds one more line, `This hook comes from the <plugin name> plugin.` The brackets always contain `command hidden`, not the Hook command:
  a command may carry credentials (for example `curl -u user:pass`, `mysql -p<password>`, or a Cookie header), and this text enters model context, session persistence, and every later
  provider request. It cannot be changed back to writing a redacted command: redaction is a blacklist, and forms the rules do not cover would be sent out unchanged. The placeholder uses the neutral
  `command hidden` and does not write a reason such as "for security", lest the model go read the Hook configuration to find the original command.
  stderr has leading/trailing whitespace removed, and over 4000 characters it is truncated with `...` added. At exit code 2, stdout is not parsed, so this text is the reason for the denial.
- The Hooks detail `blockReason` is unchanged: it remains an stderr preview (when empty, an stdout preview; when still empty, `Hook blocked execution`)
  and does not show the command.

For text when `updatedInput` does not conform to the tool schema, see `docs/model-tool-call-validation.md` at the root.

Handling when a Hook itself fails (a single Hook's `onError` field, writable on both `process` and `command`):

- `allow` (default): release it, the tool executes as usual, and failure records only a `HookRunFailed` event and a warn log.
- `deny`: effective only for `PreToolUse`. Other nonzero exits, timeouts, and known-field type errors are all equivalent to exit code `2`:
  the tool call is denied, the terminal event is `HookRunBlocked`, `blockReason` states that the interception was triggered by Hook failure, and
  `errorMessage` retains the original failure. A trusted workspace Hook whose entry script is found unavailable during pre-dispatch recheck (script deleted, unreadable,
  content changed, recheck timeout) also counts as failure. User interruption does not count as failure; workspace Hooks that did not run because they are untrusted or revoked,
  workspace Hooks whose entry script was already unavailable at session start, `async: true` Hooks, and other events are unaffected.
- A workspace Hook's `onError: "deny"` enters the declaration digest: adding or removing it requires re-trusting; the declaration digest for not writing it or writing `allow`
  is unchanged.

Release also leaves a trace: each time a user-, project-, or plugin-configured `PreToolUse` Hook releases a tool call, one info log
`hook.run.allowed` is recorded (including source, sourceKind, toolName, toolCallId, and duration). Built-in Hooks are not recorded.

Event output effects:

| Event                | Blockable               | Modifiable                                          | Model-visible context                                                             |
| -------------------- | ----------------------- | --------------------------------------------------- | --------------------------------------------------------------------------------- |
| `SessionStart`       | No                      | No                                                  | `additionalContext` injected before the first turn                                |
| `UserPromptSubmit`   | Yes                     | Does not modify the original prompt                 | `additionalContext` injected before this turn                                     |
| `PreToolUse`         | Yes                     | `updatedInput`, with tool schema validation rerun   | On both success and failure, `additionalContext` is attached after the tool batch |
| `PermissionRequest`  | Yes                     | On allow, may return `updatedInput` and permissions | No                                                                                |
| `PostToolUse`        | No                      | This phase does not replace tool output             | `additionalContext` attached after the tool batch                                 |
| `PostToolUseFailure` | No                      | No                                                  | Recovery `additionalContext` attached after the tool batch                        |
| `Stop`               | Yes, meaning do not end | No                                                  | Block reason/context injected into the next round, at most 3 consecutive times    |

Compatibility fields:

- Top-level `decision:"approve"|"block"`.
- Top-level `continue:false` blocks in `UserPromptSubmit`, `PreToolUse`, and `PermissionRequest`.
- Stop uses `decision:"block"`; for compatibility with released PixCode configurations, `continue:true` with
  `additionalContext` may also continue one round.
- `PermissionRequest` accepts both Claude's `updatedPermissions` and PixCode's historical field
  `permissionUpdates`.
- `suppressOutput:true` means Hook stdout is not projected; it does not suppress structured decision/context.

`PreToolUse` failure results include the Hook's own deny, subsequent permission denial, and tool handler failure; those early-return paths
must also retain already-produced `additionalContext` and cannot append it only on handler success or throw paths.

A tool Hook's `additionalContext` does not enter the tool result: each entry is written as
`<Event>:<ToolName> hook additional context: <context>`, as a `tool_hook_context` attachment after this batch of tool results,
grouped in tool result order, with Pre first for the same tool and multiple Hooks not merged.
The tool result contains only the tool's original text. Under MCS it is synthesized with same-batch attachments into the same system message; outside MCS it is projected as an ordinary user-side reminder
(the Anthropic Messages protocol merges it into this batch's last tool result). Attachments persist with history; App tool cards do not show Hook text.

## async Contract

A `command` hook supports `async:true`:

1. After starting the command, the Agent immediately continues the current event without waiting for the command to exit.
2. Async stdout cannot block, modify input, or inject context; those outputs are ignored.
3. Background commands remain governed by timeout and caller cancellation; after caller cancellation the command must be terminated and produce
   a Hook lifecycle event with `outcome: "cancelled"`.
4. Background Promises must catch errors and cannot produce unhandled rejections.

A `process` hook remains synchronous in this phase. `asyncRewake` is not in this phase's capability declaration.

## Settings-Page Contract

The Hooks settings page must use the same component in desktop and Web UI and satisfy:

- `.pixcode` hooks support add, edit, delete, enable/disable, and user/workspace scope.
- The form supports the 7 events, `process` / `command` types, matcher, argv, timeout, `statusMessage`,
  and command async.
- `.agents` / `.claude` hooks are marked as compatibility sources, cannot be directly edited or enabled/disabled, and provide explicit import into `.pixcode`.
- Plugin hooks are grouped separately; the list read-only displays event and command and expresses the source through the group title and plugin icon.
  Matcher, type, source path, and effective enabled state are retained as data facts and are not redundantly stacked in list rows.
- A plugin Hook's User / Workspace tab uses only the authoritative scope in overview installation records. When overview
  is degraded or an installation record is missing, `unknown` must be retained and must not default to User; a Hook with unknown scope remains visible in both
  tabs and shows a "Scope unknown" label, avoiding a fabricated source or silently lost data.
- Plugin Hook enable/disable follows plugin settings; the Hooks page creates no second override set.
- Page copy supports `zh-CN` / `en-US`, uses semantic colors and existing controls, and content and actions must not overlap on narrow screens.
- The page explicitly prompts: changes apply to new sessions.
- The page follows the unified information architecture of the MCP, Skills, and Commands settings pages: the top uses a shared Scope menu, the current
  Scope's Hook total, and a search entry; under the current Scope it groups by `Installed`, specific plugins, and `Legacy`.
- After searching, only groups containing matching Hooks are shown; with no results, a unified empty state is shown and group titles with a count of 0 are not retained.
- Within a group, a single rounded surface list container and element dividers are used. A Hook Item uses Event as its main title, and command
  uses `font-mono text-ui-sm`; directly configured items show a switch and can enter editing by whole row, plugin Hooks are read-only and use a plugin
  icon, and compatibility sources show Import.
- When creating a Hook from the current Scope, the form defaults to the same scope; the form reuses `PluginScopeMenu`.
  When editing an existing Hook, Scope cannot be migrated. When no workspace is available, the menu offers only User.
- Add/edit pages reuse the resource settings pages' back link, title, and description hierarchy; desktop and mobile Web use the same
  responsive layout.
- HooksSection must receive and pass through `workspaceIdentity`, and remote-workspace reads, writes, and session
  invalidation are isolated by `workspaceIdentity?.trim() || workspacePath`.

## Acceptance Matrix

| ID    | Event                | Proof point                                                                                             | Automation layer         |
| ----- | -------------------- | ------------------------------------------------------------------------------------------------------- | ------------------------ |
| HK-01 | `SessionStart`       | Startup matcher, snake_case stdin, first-turn context                                                   | core + desktop E2E       |
| HK-02 | `UserPromptSubmit`   | Prompt stdin, matcher does not filter, block/context                                                    | core + desktop E2E       |
| HK-03 | `PreToolUse`         | Tool matcher, deny/ask/allow, updatedInput, context; three early failure exits do not lose context      | core + desktop E2E       |
| HK-04 | `PermissionRequest`  | Triggered only on the ask path, allow/deny/modify, permission updates                                   | core + desktop E2E       |
| HK-05 | `PostToolUse`        | Complete `tool_response`, context                                                                       | core + desktop E2E       |
| HK-06 | `PostToolUseFailure` | String error, interrupt, recovery context                                                               | core + desktop E2E       |
| HK-07 | `Stop`               | Last assistant, transcript, block continuation cap                                                      | core + desktop E2E       |
| HK-08 | Config/source        | user+project+plugin order, per-Hook disabled truly skipped                                              | adapter/bootstrap/core   |
| HK-09 | Settings             | `.pixcode` writable, legacy importable, plugin read-only visible                                        | service/UI + desktop E2E |
| HK-10 | Executors/async      | Process argv, command shell/fire-and-forget, parent cancellation, background lifecycle, error isolation | core + desktop E2E       |

The full window-level suite uses `HK-LC-01`, `HK-EF-01`, `HK-ST-01`, and `HK-UP-01`, defined in
`docs/testing/hooks-e2e-coverage-matrix.md`. Among these, parent cancellation remains in core's deterministic AbortSignal
test; window-level verification confirms that an async command really starts/completes and that its stdout decision does not reverse-change an event that has already continued.
