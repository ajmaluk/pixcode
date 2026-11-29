# PixCode Hooks Implementation Status

> Document purpose: to help later contributors quickly understand PixCode hooks' layered architecture, supported capabilities, and known gaps and evolution directions.
>
> Updated: 2026-07-10
> Related specifications: `docs/plugin-hooks-compat.md`, `apps/pixcode-cli/docs/design/v2/hooks.md`

---

## 1. Architecture Layers (Required Reading)

PixCode hooks are **not a single module**; they are divided into two layers, and behavior may be inconsistent:

| Layer                   | Path                                                                                                         | Responsibility                                                 | Actually executes?                          |
| ----------------------- | ------------------------------------------------------------------------------------------------------------ | -------------------------------------------------------------- | ------------------------------------------- |
| **UI / Settings layer** | `packages/services/src/hooks/hooksService.ts`<br>`packages/ui/src/store/hooksStore.ts`                       | Reads, displays, edits, and writes runtime hooks configuration | Takes effect through `.pixcode/config.json` |
| **CLI Runtime layer**   | `apps/pixcode-cli/packages/core/src/hooks/`<br>`apps/pixcode-cli/packages/core/src/runtime/methods/hooks.ts` | Triggers, executes, and aggregates decisions in the agent loop | **Yes**                                     |

**Important conclusion**: the UI layer can read legacy hooks in `.claude/settings.json` / `.agents/settings.json`, but the **runtime does not automatically execute** those configurations; only hooks written into `.pixcode/config.json` or injected through **enabled plugins** run in a session.

---

## 2. Runtime-Supported Events (7)

Definition: `apps/pixcode-cli/packages/contracts/src/hooks/index.ts`

| Event                | Trigger point                                                    | Blockable                        | Main code entry                                      |
| -------------------- | ---------------------------------------------------------------- | -------------------------------- | ---------------------------------------------------- |
| `SessionStart`       | After session creation/resume, before the first prompt           | No (P0 ignores `continue:false`) | `runtime/methods/hooks.ts` → `turn.ts` / `resume.ts` |
| `UserPromptSubmit`   | After user input enters the turn, before writing message history | Yes                              | `runtime/methods/turn.ts`                            |
| `PreToolUse`         | After tool input schema validation, before permission check      | Yes                              | `tool/executor/hook-flow.ts`                         |
| `PermissionRequest`  | After permission returns `ask`, before broker UI                 | Yes                              | `tool/executor/hook-flow.ts`                         |
| `PostToolUse`        | After tool success, before the result is serialized to the model | No                               | `tool/executor/hook-flow.ts`                         |
| `PostToolUseFailure` | After tool failure                                               | No                               | `tool/executor/hook-flow.ts`                         |
| `Stop`               | Before a turn is about to complete                               | Yes (can continue, cap 3 times)  | `runtime/methods/turn-stop.ts`                       |

`SessionStart` `source` matcher values: `startup | resume | fork | clear | compact` (a forked session opened before its first input uses `fork`).

---

## 3. Hook Types

| Type                    | Runtime support   | Description                                                                                 |
| ----------------------- | ----------------- | ------------------------------------------------------------------------------------------- |
| `process`               | ✅                | argv form: `command` + `args[]`, executed through `ExecutionPort`, **not shell by default** |
| `command`               | ✅                | Shell string, for compatibility with Claude plugins (such as superpowers `run-hook.cmd`)    |
| `prompt`                | ❌                | LLM-evaluated hook                                                                          |
| `agent`                 | ❌                | Agentic verifier hook                                                                       |
| `http`                  | ❌                | HTTP POST hook                                                                              |
| `callback` / `function` | ⚠️ Tests/SDK only | `InMemoryHookRunner` in-memory callback, not a user-configuration persisted form            |

Implementation entry: `apps/pixcode-cli/packages/core/src/hooks/configured-runner.ts`

---

## 4. Configuration Sources and Merge Order

### 4.1 Runtime Effective Configuration

1. **User level**: `~/.pixcode/cli/config.json` → `hooks` field
2. **Project level**: `<workspace>/.pixcode/config.json` → `hooks` field
3. **Plugin level**: enabled plugins' `hooks/hooks.json` or manifest `hooks` field

Merge logic: `mergeRuntimeHooks()` in `apps/pixcode-cli/packages/bootstrap/src/app/runtime-config.ts`
→ user/project hooks come first, **plugin hooks are appended after**.

Plugin discovery specification is in `docs/plugin-hooks-compat.md`:

- Manifest priority: `.pixcode-plugin` > `.claude-plugin` > `.codex-plugin`
- Standard path `hooks/hooks.json` loads automatically
- Unknown events record a warning and do not block plugin loading

### 4.2 Settings-Page Sources and Write-Back

`hooksService.loadHooks()` reads in order:

```
project: .pixcode → .agents → .claude
user:    .pixcode → .agents → .claude
```

Source behavior:

- PixCode native: both `process` / `command` are editable and individually enable/disableable, with user/project written back to the corresponding
  `.pixcode/config.json`.
- Legacy Claude/Agents: displayed in import-only, disabled state; one-click import copies them as same-scope PixCode
  hooks and never silently executes or writes back legacy files.
- Plugins: the settings page read-only displays plugin name, event, matcher, command, and plugin enablement state from the plugin runtime catalog;
  the enable/disable entry remains on the plugin management page.

Modifying a Hook invalidates a draft session that has not yet started; a running session or one with history retains configuration snapshot semantics.

---

## 5. Execution Model

```text
Hook trigger
  → InMemoryHookRunner.run()
    → matcher regex matching (no matcher = match all)
    → serially execute matching hooks
      → stdin: HookInput JSON (camelCase + Claude snake_case compatibility fields)
      → ExecutionPort: process(argv) or command(shell)
      → stdout: parse as HookJSONOutput
      → processHookOutput() aggregates decisions
  → inject additionalContext / block / modify tool input
```

### 5.1 Matcher Matching Fields

| Event                                                                     | `matchValue`                                          |
| ------------------------------------------------------------------------- | ----------------------------------------------------- |
| `PreToolUse` / `PermissionRequest` / `PostToolUse` / `PostToolUseFailure` | `toolName`                                            |
| `UserPromptSubmit`                                                        | No query; execute all matcher groups under that event |
| `SessionStart`                                                            | `source`                                              |
| `Stop`                                                                    | No query; execute all matcher groups under that event |

Implementation: `apps/pixcode-cli/packages/core/src/hooks/output.ts` → `matchesHookMatcher()`. Simple
`A|B` uses exact option matching, `*` matches all, and other strings are handled as regex; tool names also support compatibility aliases.

### 5.2 stdin / stdout Contract

- **stdin**: structured `HookInput`; tool events retain `toolName` / `toolInput` / `toolCallId` and complete the Claude compatibility aliases `tool_name` / `tool_input` / `tool_use_id`; all events carry a temporary `transcript_path` / `transcriptPath`; `PostToolUse` carries a complete `tool_response`, and a failure event's `error` is fixed as a string with `is_interrupt`
- **stdout**: empty output or non-JSON text is a successful diagnostic; JSON output validates known fields and ignores unknown fields
- **exit code 0**: normal, parse stdout
- **exit code 2**: block (PreToolUse / PermissionRequest / UserPromptSubmit; Stop's continue semantics are counted separately)
- **Other exit codes**: non-blocking errors recorded as diagnostics; when a `PreToolUse` Hook is configured with `onError: "deny"`, it intercepts as exit code 2 (see "stdout, Exit Codes, and Event Effects" in `docs/hooks-runtime-contract.md`)

Claude-compatible input projection is centralized in `configured-runner-input.ts`, avoiding field drift from different events splicing fields separately.

### 5.3 Environment Variables and Template Substitution

Child-process injection (excerpt):

- `PIXCODE_SESSION_ID` / `CLAUDE_SESSION_ID` / `CLAUDE_CODE_SESSION_ID`
- `PIXCODE_PROJECT_DIR` / `CLAUDE_PROJECT_DIR`
- Plugins: `PIXCODE_PLUGIN_ROOT`, `PIXCODE_PLUGIN_DATA`, `PIXCODE_PLUGIN_ID`, `PIXCODE_PLUGIN_NAME`
- Compatibility: `CLAUDE_PLUGIN_ROOT`, `CLAUDE_PLUGIN_DATA`

Command strings support template substitution such as `${PIXCODE_PLUGIN_ROOT}`; `${CLAUDE_SKILL_DIR}` / `${PIXCODE_SKILL_DIR}` explicitly errors when there is no skill context.

### 5.4 Decision Aggregation

Priority: **deny/block > ask > allow > passthrough**

- Multiple `updatedInput` values: in execution order, **the last valid complete replacement input** takes effect
- Multiple `additionalContext` values: concatenated in order, subject to a budget limit (lifecycle injection cap about 24k chars)
- `Stop` continuation: at most 3 consecutive times (`MAX_STOP_HOOK_CONTINUATIONS`)

### 5.5 Observability

Session events (`HookRunStarted` / `Completed` / `Failed` / `Blocked`) are emitted through `InMemoryHookRunner`.
Lifecycle additional context is injected into message history as a `hook_context` attachment.
`command.async:true` executes fire-and-forget, and the current turn does not wait for its output; completion or failure still emits a lifecycle event.

---

## 6. Hook Output Capabilities (Supported by PixCode)

### 6.1 Common Fields

- `continue`, `reason` / `stopReason`
- `additionalContext`, `additional_context` (snake_case alias normalized)
- `suppressOutput`, `systemMessage`
- `hookSpecificOutput` (branched by `hookEventName`)

### 6.2 Event-Specific

| Event                                | Output capability                                                                                      |
| ------------------------------------ | ------------------------------------------------------------------------------------------------------ |
| `PreToolUse`                         | `permissionDecision` (allow/ask/deny), `permissionDecisionReason`, `updatedInput`, `additionalContext` |
| `PermissionRequest`                  | `decision.behavior` (allow/deny), `updatedInput`, `permissionUpdates`                                  |
| `UserPromptSubmit`                   | `additionalContext`; `continue:false` blocks the prompt                                                |
| `SessionStart`                       | `additionalContext`                                                                                    |
| `PostToolUse` / `PostToolUseFailure` | `additionalContext`                                                                                    |
| `Stop`                               | `additionalContext`; `continue:true` + context continues; compatible with `decision:"block"`           |

### 6.3 Output Fields Not Yet Supported

- `updatedMCPToolOutput`
- `initialUserMessage`
- `watchPaths` (FileChanged / CwdChanged linkage)
- `WorktreeCreate.worktreePath`
- Elicitation-related `action` / `content`
- `PermissionDenied.retry`

---

## 7. Plugin Compatibility Points

To be compatible with Claude Marketplace plugin hooks, PixCode covers the following aspects:

- Semantics and decision-priority design goals for the core 7 events
- `command` hook + Claude environment variables / path templates
- `SessionStart` → `additionalContext` → `hook_context` injection
- `Stop` + `transcript_path` compatibility (ralph-loop and similar)
- Plugin `hooks/hooks.json` discovery and merging
- Main `hookSpecificOutput` structure
- Exit code 2 blocking semantics (tool / permission / prompt paths)
- Non-JSON stdout diagnostics and unknown JSON fields ignored
- `PostToolUse.tool_response`, failure string error / `is_interrupt`
- `command.async:true` fire-and-forget

---

## 8. Known Gaps and Risks

### 8.1 User Experience Boundaries

The settings page explicitly separates "Configured Hooks", "Compatibility Configuration", and "Plugin Hooks": only PixCode native configuration and enabled
plugins enter the runtime; legacy configuration must be explicitly imported by the user. Settings-page changes affect newly created or not-yet-started drafts
and do not hot-modify a running session.

### 8.2 Functional Gaps (Roughly by Priority)

| Priority     | Gap                                                             | Description                                  |
| ------------ | --------------------------------------------------------------- | -------------------------------------------- |
| P1 ecosystem | `PreCompact` / `PostCompact`                                    | Linkage with context compaction              |
| P1 ecosystem | `SubagentStart` / `SubagentStop`                                | Subagent-scenario plugin dependencies        |
| P1 ecosystem | `SessionEnd`                                                    | Cleanup/reporting hooks                      |
| P2           | `prompt` / `agent` / `http` hook types                          | Advanced hook forms                          |
| P2           | `asyncRewake` / `once` / `if` pre-filtering                     | Performance and security refinement          |
| P2           | Config snapshot                                                 | Prevent configuration drift during a session |
| P3           | Notification / Elicitation / Worktree / FileChanged and similar | Complete event coverage                      |

P1 planning in the design document is in `apps/pixcode-cli/docs/design/v2/hooks.md`.

### 8.3 Internal Special Case

When the session mailbox is enabled, `AgentRuntime` additionally registers in-memory hooks (`createSessionMailboxHookRegistrations`), which are an internal mechanism rather than user-configured hooks. It registers `UserPromptSubmit`, `PostToolUse`, `PostToolUseFailure`, and `Stop`; both post-tool events queue mail as a guide, so delivery also occurs after an error result ("Definition of failure" in `apps/pixcode-cli/docs/design/v2/hooks.md`).

---

## 9. Key Code Index

| Module                              | Path                                                                                                |
| ----------------------------------- | --------------------------------------------------------------------------------------------------- |
| Event / input-output schema         | `apps/pixcode-cli/packages/contracts/src/hooks/index.ts`                                            |
| Hook runner                         | `apps/pixcode-cli/packages/core/src/hooks/runner.ts`                                                |
| Configuration → callback adaptation | `apps/pixcode-cli/packages/core/src/hooks/configured-runner.ts`                                     |
| Output parsing and aggregation      | `apps/pixcode-cli/packages/core/src/hooks/output.ts`                                                |
| Lifecycle triggering                | `apps/pixcode-cli/packages/core/src/runtime/methods/hooks.ts`                                       |
| Tool-chain triggering               | `apps/pixcode-cli/packages/core/src/tool/executor/hook-flow.ts`                                     |
| Runtime configuration merging       | `apps/pixcode-cli/packages/bootstrap/src/app/runtime-config.ts`                                     |
| Plugin hook discovery               | `apps/pixcode-cli/packages/adapters/src/plugins/index.ts`                                           |
| UI configuration read/write         | `packages/services/src/hooks/hooksService.ts`                                                       |
| Shared types (UI)                   | `packages/shared/src/hooks.ts`                                                                      |
| Plugin compatibility specification  | `docs/plugin-hooks-compat.md`                                                                       |
| v2 design / acceptance              | `apps/pixcode-cli/docs/design/v2/hooks.md`                                                          |
| 7-event contract tests              | `apps/pixcode-cli/packages/core/tests/hooks-seven-events.test.ts`                                   |
| Full desktop E2E                    | `packages/desktop/test/e2e/conversation-session/hooks/conversation-session-hooks-lifecycle.test.ts` |

---

## 10. Follow-Up Analysis Suggestions

1. **Compact / Subagent events**: inspect existing plugin and marketplace dependencies to determine the minimal P1 event set.
2. **async rewake**: introduce registry/rewake state only when a plugin truly depends on waking the model after background completion.
3. **Security**: clarify workspace trust and explicit project hook enablement policy.
4. **Test matrix expansion**: the core 7 events are already covered; later expand incrementally by new events and high-risk sources without doing a no-benefit full cross product.

---

## 11. Reference Test Commands

```bash
# Unit tests (lifecycle + tool hooks)
pnpm --filter @pixcode/core test runtime-hooks
pnpm --filter @pixcode/core test tool-hook-context

# hooksService + settings page
pnpm exec vitest run packages/services/test/hooksService.test.ts packages/ui/test/hooksSection.test.ts

# Full 7-event desktop lifecycle
pnpm --filter @pixcode/desktop exec wdio run wdio.conf.ts \
  --spec './test/e2e/conversation-session/hooks/conversation-session-hooks-lifecycle.test.ts'
```
