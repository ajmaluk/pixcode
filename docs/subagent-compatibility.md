# Subagent Claude Code Compatibility Specification

## 2026-09-14 Agent Catalog Carrying Update

The current catalog carrying contract is in [Agent listing attachment](subagent-listing-attachment.md): the catalog
migrates from tool descriptions to `agent_listing_delta` attachments (projected by capability and position as MCS or user reminders), completed after compact from retained history.
Future additions/removals are reserved through read-only definitions entries; existing loading, override precedence, and execution snapshots retain the original contract.

> **Current status**: runtime alias rules remain effective; UI historical compatibility has migrated to V4 tool row adaptation and the unified ToolCall renderer.

## Background

PixCode's subagent dispatch tool name is `Agent`, while the Claude Code plugin ecosystem's subagent dispatch tool name is `Task`. Skill docs for `.claude-plugin` such as Superpowers directly require models to call `Task`; if only a prompt mapping is appended at `SessionStart`, models, hook matchers, background task recovery, and UI projections will still each have inconsistent interpretations.

Therefore PixCode's compatibility goal is to integrate `Task` as a structured runtime alias, not to text-patch individual plugins. Provider-visible `tools[]` for first-party models still exposes only canonical `Agent`; `Task` is used only for historical calls, hook matchers, and internal compatibility.

## Compatibility Principles

- `Agent` is PixCode's canonical subagent tool.
- `Task` is the Claude Code compatibility runtime alias, delegating underneath to the `Agent` handler, but by default does not enter provider-visible `tools[]`.
- Both share input/output schemas, permission capabilities, result budgets, timeout, cancellation, and trace policies.
- The compatibility layer must not change actual tool call traces: when a model calls `Agent`, hook input remains `Agent`; when a model calls `Task`, hook input remains `Task`.
- Do not inject tool mappings through Superpowers-specific additional context; all Claude Code plugins reuse the same runtime compatibility.

## Tool Registration

`Task` registers as an independent `ToolEntry` but reuses `agentToolEntry`'s handler and runtime declarations; `ToolRegistry.toContracts()` filters aliases with `providerVisible: false`. Registration boundaries are identical to `Agent`:

- Parent runtimes register `Agent` / `Task` runtime entries only when `subagentPort` exists.
- Without subagent capability, neither runtime entry registers, avoiding historical/internal calls reaching unexecutable tools.
- Provider-visible `tools[]` contains only `Agent`, not `Task`.
- Allowlists still filter by actual tool name; when an explicit allowlist does not include `Task`, `Task` is not additionally allowed.

Core implementation locations:

- `apps/pixcode-cli/packages/core/src/tool/handlers/agent.ts`
- `apps/pixcode-cli/packages/core/src/tool/handlers/index.ts`
- `apps/pixcode-cli/packages/core/src/tool/compat.ts`

## Child Runtime Anti-Recursion

Child agent runtimes currently prohibit continued recursive subagent creation. Previously only `Agent` was filtered; after adding `Task`, both must be treated as the same class of subagent dispatch tools.

Rules:

- With `allowedTools: ["*"]`, inherit available tools from the parent tool list but filter `Agent` / `Task`.
- When `disallowedTools` exists, still filter subagent dispatch tools first, then apply disallow.
- Explicit `allowedTools` does not additionally expand aliases; child runtimes themselves do not register `Agent` / `Task`, so even profile miswrites will not make them available.
- Child runtimes do not expose `EnterPlanMode` / `ExitPlanMode`. The reason is subagents have no reliable user approval recovery surface; once a child model enters plan mode, `ExitPlanMode` requests user confirmation and may make the parent turn wait forever. This restriction must be uniformly enforced at the child provider-visible tool list layer, covering built-in `general-purpose`, `Explore`, custom profiles' `tools: ["*"]`, and explicit `tools`.

Core implementation locations:

- `apps/pixcode-cli/packages/core/src/runtime/methods/subagent.ts`
- `apps/pixcode-cli/packages/core/src/tool/compat.ts`

## Hook Matcher Compatibility

Claude Code plugin hooks may write `matcher: "Task"`, while PixCode native calls may still be `Agent`. The PixCode hook runner supports one actual `matchValue` plus a set of compatibility `matchValues`:

- `Agent` calls match `Agent` and `Task` matchers.
- `Task` calls match `Task` and `Agent` matchers.
- `toolName` in hook stdin always retains the actual tool name that occurred.
- Other hook events are unaffected; without aliases, matching still uses a single matcher.

Core implementation locations:

- `apps/pixcode-cli/packages/core/src/hooks/types.ts`
- `apps/pixcode-cli/packages/core/src/hooks/runner.ts`
- `apps/pixcode-cli/packages/core/src/tool/executor/hook-flow.ts`
- `apps/pixcode-cli/packages/core/src/tool/compat.ts`

## Background Tasks and Permissions

`Agent` / `Task` always run in the background when the "subagents always run in background" switch (runtime `subagents.alwaysBackground`) is on (default), returning `async_launched` at startup; when off, `run_in_background` requests for background return `async_launched`. Background task tracking needs to treat `Task` as the same class of subagent task:

- `Task` async launches recover snapshots through `subagentPort.getTask`.
- `Task` does not use ordinary execution background cancel; like `Agent`, it is managed by subagent lifecycle.
- Permission service / scheduler classifies `Task` as a read-only, low-risk session-scope subagent tool, with permission declarations still from shared `agentToolEntry.permission`.
- Switch on (2026-11-18): model-visible input has no `run_in_background`; when plugin instructions or models still pass it, the runtime schema drops the field without error. Each call directly returns `async_launched` and enters the background snapshot lifecycle; executions prohibiting background (`modelOverride.background: "deny"`) run in the foreground instead, without error.
- Switch off: `run_in_background` is a fixed capability of `Agent` / `Task`: background execution requests directly return `async_launched` and enter the background snapshot lifecycle; foreground execution can auto-switch into the same background path after timeout via `subagents.autoBackgroundMs`; when users send immediately during foreground execution, foreground-waiting executions also switch into the same background path; startup stages, closing stages (child completed, failed, or idle timeout), and background-prohibited executions cancel as before (2026-10-29, see `apps/pixcode-cli/docs/design/v2/loop/turn-steering.md` foreground subagent to background).
- Switch rules are in `apps/pixcode-cli/docs/design/v2/tool/07-subagent.md` "PixCode Current Implementation".

Core implementation locations:

- `apps/pixcode-cli/packages/core/src/tool/executor/background-tasks.ts`
- `apps/pixcode-cli/packages/core/src/permission/service.ts`
- `apps/pixcode-cli/packages/core/src/tool/scheduler.ts`

## UI and Historical Data

The App/UI layer needs to recognize both current `Task` and historical PixCode Agent projections:

- `packages/shared/src/tool-identity.ts` classifies `Task` into the `agent` family.
- Service layer and UI message normalization accept `Task` when parsing agent activity results.
- `packages/ui/src/lib/toolIdentity.ts` retains legacy fallback: historical data with `kind: "think"` + `title: "Task"` remains legacy agent identity and must not be mis-upgraded to non-legacy because `Task` became a current tool name.

Core implementation locations:

- `packages/shared/src/tool-identity.ts`
- `packages/services/src/pixcode-agent/pixcodeTaskServiceAdapter.ts`
- `packages/ui/src/v4/toolCallRowAdapter.ts`
- `packages/ui/src/ToolCallBlocks.tsx`
- `packages/ui/src/lib/toolIdentity.ts`

## Test Matrix

Key regression coverage:

- `apps/pixcode-cli/packages/core/tests/tool-contracts.test.ts`: `Agent` / `Task` register only when subagent port is available, sharing handler/schema/permission; provider-visible contracts contain only `Agent`.
- `apps/pixcode-cli/packages/core/tests/tool-hook-context.test.ts`: `Agent` / `Task` hook matcher aliases match bidirectionally, hook input not rewritten.
- `apps/pixcode-cli/packages/core/tests/main-tool-pool.test.ts`: parent runtime has `Agent` runtime capability, `Task` retained only as non-provider-visible alias.
- `apps/pixcode-cli/packages/core/tests/subagent-explore.test.ts`: child runtimes do not expose `Agent` / `Task`.
- `apps/pixcode-cli/packages/core/tests/tool-executor-trace.test.ts`: Superpowers `SessionStart` no longer appends dedicated tool mappings.
- `packages/ui/test/toolIdentity.test.ts`: current `Task` and historical `title: "Task"` legacy projection boundaries do not cross.

## Extension Rules

When adding Claude Code tool compatibility aliases, simultaneously check:

- Whether tool registration should expose a real provider-visible tool or only a runtime alias.
- Whether hook matchers need aliases, while hook input should still retain actual tool names.
- Whether child runtime allowlists/disallowlists need to filter recursive or dangerous capabilities.
- Whether background tasks, permission, and scheduler handle them as the same tool family.
- Whether shared/UI identity would harm historical projection data.
- Whether `docs/plugin-hooks-compat.md` and specific plugin specs need updates.
