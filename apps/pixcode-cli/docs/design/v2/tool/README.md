# PixCode CLI Tool Design v2

## Document positioning

This directory records the tool contract and implementation checklist for PixCode v2. The current public tool contract has advanced from the early `L1 Candidate Contract` to the runtime consumption stage: fields, behaviors, permission boundaries and failure paths are still based on this article as the design basis, but there are already stable shared TypeScript contracts, built-in tool declarations, registry projections and executor/scheduler consumption closed loops.

Document order is based on current priority:

1. [Read](01-read.md)
2. [Write](02-write.md)
3. [Edit](03-edit.md)
4. [Bash](04-bash.md)
5. [Glob](08-glob.md)
6. [Grep](09-grep.md)
7. [WebFetch](05-webfetch.md)
8. [AskUserQuestion](06-ask-user-question.md)
9. [Subagent](07-subagent.md)
   - [Background Subagent first version implementation plan (history)](07-subagent-background-plan.md)
   - [RespondToCoordinator current contract](../../../../../../docs/subagent-respond-to-coordinator.md)
10. [TodoRead / TodoWrite](10-todo.md)
11. [Tool Input Normalization](12-input-normalization.md)
12. [WebSearch](13-websearch.md)
13. [Workflow](15-workflow.md)
14. [EnterPlanMode / ExitPlanMode](16-plan-mode.md)
15. [ToolSearch](19-tool-search.md)
16. [node_repl call ledger: trusted facts in the result](20-node-repl-call-ledger.md)

## Public tool form

Each tool is an object with runtime schema and life cycle hooks. The core fields include:

- `name`, `searchHint`, `description`, `prompt`
- `inputSchema`, `outputSchema`
- `validateInput`
- `checkPermissions`
- `call`
- `mapToolResultToToolResultBlockParam`
- `isReadOnly`, `isConcurrencySafe`, `isDestructive`
- `requiresUserInteraction`
- `maxResultSizeChars`
- `getPath`, `preparePermissionMatcher`
- Summary, activity, result, rejected, error hooks related to UI rendering

UI details do not belong to the tool contract; the tool layer needs to have a stable schema, permission metainformation, side effect declarations, cancellation semantics, output budget, result placement strategy, observable events, and serialization strategy for results visible to the model.

Asynchronous client negotiation of permission `ask` see [Permission Broker](../permission-broker.md). The tool layer only generates permission intent and displayable context, and whether to allow it to continue is decided by the broker after waiting for the client results.

## Unified life cycle

The PixCode v2 tool runtime should be scheduled in the following order:

1. `parseInput`: Use runtime schema to verify and standardize input.
2. `backfillObservableInput`: Only the derived fields visible to observations, hooks, and permission judgments are filled in. The original input sent to the model cannot be modified.
3. `validateInput`: Execute before `PreToolUse` hook that does not require user authorization or is low-risk
   tool-specific Input verification, if it fails, it will return a structured error code and actionable prompts, and will not run again.
   `PreToolUse`, permission judgment, handler or `PostToolUseFailure`.
4. `checkPermissions`: Combine tool declaration, permission mode, allow/deny/ask rules, workspace and path security policies to determine allow, ask, and deny; `ask` must enter the permission broker and wait for the client's reply, and cannot be treated as an immediate rejection.
5. `call`: execute tool. The business layer only expresses intentions, and actual files, processes, and network I/O must go through the adapter.
6. `recordState`: Update read cache, file history, task state, trace span, artifact reference and other states.
7. `serializeResult`: Convert the internal output into a tool result visible to the model. The large result goes into artifact/storage and only previews and references are returned.
8. `renderProjection`: UI is rendered from projection or event stream, and tool internal state is not read.

The handler returns internally when it detects an expected tool-specific failure at an existing execution location.
`{ result: false, errorCode, message }`; Successful output and normal life cycle are not affected. error code and naked
message is maintained by a specific tool module, and the executor is only responsible for uniformly assembling structured error and
provider-visible `<tool_use_error>`, may not branch by tool name or parse English message. I/O, cancel,
Race conditions and other unpredictable exceptions continue to follow the general exception path.

Stable semantic errors that need to be rejected before the hook are returned by `ToolEntry.validateInput`
`{ result: false, errorCode, message }` shape. Handlers that rely on mutable runtime still need to be actually executed
Position rechecking to handle race conditions when state changes after verification or when hooks modify inputs.

## Public Contract Requirements

Every PixCode tool must declare:

- `inputSchema`: Verifiable at runtime, you must not rely solely on TypeScript types when crossing LLM, SDK, MCP, and session storage boundaries.
- `outputSchema`: A structure describing successful results. The failure path uses a stable error type and does not mix in ordinary strings.
- `capability`: A sentence describing the capability, used for tool search and permission explanation.
- `readOnly`: Whether it is read-only. Dynamic read-only tools must evaluate on input.
- `destructive`: whether it is possible to delete, overwrite, send or have irreversible side effects.
- `sideEffectScope`: distinguish at least `none`, `workspace`, `git`, `network`, `system`, `session`, `userInteraction`.
- `concurrencySafe`: whether it can run concurrently with other tools.
- `timeout`: Default timeout, maximum timeout and whether caller override is supported.
- `cancellation`: How external side effects are stopped, cleaned up or marked after cancellation.
- `permission`: Permission rule matching content, recommended rules, deny priority and user-visible reasons.
- `resultBudget`: Inline result size, placement strategy and preview strategy.
- `trace`: All validate, permission, adapter I/O, state update and result serialization must carry the same `traceId`.

### Implement verification (2026-05-07)

This round of verification confirms that the L0-L3 main line of the public tool contract has been implemented. In the future, these capabilities should not be repeatedly implemented as pure plan items:

- The shared contract is located in `packages/contracts/src/tools/contract.ts` and covers `capability`, `inputSchema`, `outputSchema`, `permission`, `resultBudget`, `timeout`, `cancellation` and `trace`.
- The core entry type is located in `packages/core/src/tool/types.ts`, `ToolEntry` inherits the shared contract and supplements handler, runtime schema and metadata.
- The built-in tool declares the complete public contract in `packages/core/src/tool/handlers/` and also mounts `runtimeInputSchema` / `runtimeOutputSchema` as the only Zod source of JSON Schema; `packages/core/tests/tool-contracts.test.ts` covers declaration completeness, runtime schema presence, provider-compatible JSON Schema and registry projection.
- `toContracts()` of `packages/core/src/tool/registry.ts` has projected `outputSchema`, permissions, budgets and runtime metadata to the model contract.
- `packages/core/src/runtime/methods/tools.ts` and `packages/core/src/tool/scheduler.ts` have given priority to using `permission.sideEffectScope` with the concurrent metadata scheduling tool to avoid relying on the old tool-name read-only table.
- `packages/core/src/tool/executor.ts` has consumed `timeout`, `cancellation`, `resultBudget`, `outputSchema` and artifact store. The failure path returns to the structured tool error and does not inject illegal output into the model context.
- `packages/core/tests/tool-executor-trace.test.ts` overrides resultBudget truncation, artifact writing and outputSchema fail-closed; `packages/adapters/tests/tool-artifact-store.test.ts` overrides Node artifact store.

### L0/L1 landing constraint (implemented, still as a new tool access control)

The current implementation has implemented L0/L1: declaration integrity of public contract types and built-in tools. Subsequently added tools are not allowed to register only `handler` and `inputSchema`, and the following three types of declarations must be completed at the same time:

The "statement" here is not a whole paragraph of prompt text sent to the model, but a structured contract. The provider adapter only projects the parts required by the model, such as `name`, `description`, `capability`, `inputSchema`, `outputSchema`; `permission`, `resultBudget`, `timeout`, `cancellation`, `trace` are mainly consumed by PixCode runtime, executor, permission, scheduler, artifact/storage and observation links.

1. Model visible projection:
   - `name`
   - `description`
   - `capability`
   - `inputSchema`
   - `outputSchema` (even if the current provider does not consume it, it must exist in the PixCode contract)

2. runtime consumable statement:
   - `runtimeInputSchema`
   - `runtimeOutputSchema`
   - `readOnly`
   - `destructive`
   - `sideEffectScope`
   - `concurrentSafe`
   - `timeout`
   - `cancellation`
   - `resultBudget`
   - `trace`

3. Permission statement:
   - `permission.permission`
   - `permission.reason`
   - `permission.riskLevel`
   - `permission.sideEffectScope`
   - `permission.needsApproval`
   - `permission.patternSources`
   - `permission.denyPriority`

`inputSchema` and `outputSchema` are provider-neutral JSON Schemas, not Zod objects; but the JSON Schema of the built-in tool should no longer be maintained manually. The built-in tool must use Zod runtime schema as the only source and derive provider-neutral JSON Schema through the unified conversion entry of `packages/contracts/src/tools/json-schema.ts`. This can avoid problems such as `enum` missing `type`, optional field required drift, and nested object constraints being inconsistent.

External tools (such as MCP, dynamic tools) can carry native JSON Schema, but they must go through the same type of schema normalization before entering the registry or provider adapter: completing object `properties`, infer explicit `type` for `enum` / `const`, remove `$schema` / `$ref` / `definitions` and other generation details that are not consumed by the provider. The provider adapter can only consume normalized JSON Schema and does not directly transparently transmit schema from unknown sources.

Zod, Effect Schema or other runtime schemas can be reserved as `runtimeInputSchema` / `runtimeOutputSchema` for subsequent verification by the executor; the current built-in tool uses Zod uniformly first. It is prohibited to maintain a handwritten JSON Schema and a Zod schema in parallel for the same built-in tool for a long time.

### L2 Runtime consumption constraints (implemented, continue to expand coverage)

L2 has made public contracts not just for registration and display, the runtime will actually read these declarations. Subsequent changes must maintain the following closed loop:

- The executor uses `timeout.defaultMs`, `timeout.maxMs` and `timeout.allowCallOverride` to calculate the outer timeout for each tool call.
- The executor creates a child `AbortSignal` for each tool call, timeouts and user cancellations must be propagated to the handler and subsequent adapter I/O.
- The executor uses `resultBudget` to generate `modelContent` visible to the model; the complete `output` can be left to internal state, UI or artifacts, but must not directly feed back the model message history.
- The scheduler preferentially uses `permission.sideEffectScope` to determine the concurrency safety boundary to avoid continuing to schedule according to old information after metadata and permission declarations are forked.
- The tool result event should contain truncation status, original size, return size, budget policy and available artifact references to facilitate subsequent UI, auditing and recovery link takeover.
- The handler's failure return is not a successful output and must not enter output schema verification, successful serialization,
  `PostToolUse` or background task tracing; existing `PostToolUseFailure`, `ToolCallError` and failure log links should be inherited.
- When the handler returns normally but the result is an error result (`isToolOutputError`, the same judgment as `is_error` of tool_result,
  For example, Bash non-zero exit, MCP `isError: true`), the result is verified, serialized and emitted as `ToolCallResult` as usual,
  Hook runs `PostToolUseFailure` instead and not `PostToolUse` (`hooks.md` "Definition of Failure").

### L3 Artifact and Output verification constraints (implemented, incrementally enhanced according to schema requirements)

L3 has completed two runtime closed loops:

- Successful tool output must be verified by `outputSchema`. Verification failure is a tool contract violation and is returned as structured `tool_execution_failed`, without injecting illegal results into the model context.
- The first version of JSON Schema verification covers the subset used by the current tool contract: `type`, `anyOf`, `oneOf`, `const`, `enum`, `required`, `properties`, `additionalProperties`, `items`, `minItems`, `maxItems`, `minimum`, `maximum`, `minLength`, `maxLength`. `anyOf` matches at least one branch, `oneOf` matches exactly one branch, and `invalid_union` is reported when not satisfied; when both are written to the same node, check once each, and both are satisfied; other keywords of the same node are checked as usual (2026-11-14 added `anyOf`: union and nullable of the tool schema are changed to `anyOf`; 2026-11-16 Fixed skipping when the two coexist `oneOf`, see root directory `docs/model-tool-call-validation.md`). If the subsequent schema uses more keywords, validator and test must be expanded first.
- When `resultBudget.strategy: "artifact"` and `artifact.enabled: true`, full serialized results that exceed the model budget must be written to artifact/storage via `ToolArtifactStorePort`. The executor can only rely on port and cannot directly call the file system or session sqlite.
- Artifact writing must carry `sessionId`, `turnId`, `toolCallId`, `toolName` and `trace`, and the returned `uri` or `path` enters the tool result event with a truncation prompt.
- If the artifact store is not configured, the executor will still truncate the model content by `resultBudget`, but will not forge artifact references.

### Add Tool Checklist

When adding a new tool, proceed in the following order:

1. First write down the capabilities, input, output, permissions, failure path, side effect scope, cancellation semantics, result budget and trace propagation in `docs/design/v2/tool/`.
2. Define Zod runtime input/output schema and TypeScript types in `packages/contracts/src/tools/`; `*InputJsonSchema` / `*OutputJsonSchema` must be derived from Zod schema by the unified helper, and do not be written by hand except for external tool schema normalization.
3. Register `ToolEntry` in `packages/core/src/tool/handlers/`, which must contain `capability`, `inputSchema`, `outputSchema`, `runtimeInputSchema`, `runtimeOutputSchema`, `permission`, `resultBudget`, `timeout`, `cancellation`, `trace`.
4. All files, subprocesses, networks, skills, and storage I/O in the handler must go through the adapter/port and continue to pass `traceId`.
5. Tools with side effects must declare `needsApproval: true` or give clear read-only proof; the default for writing class tools is `sideEffectScope: "workspace"`, and the default for child processes is at least `"system"`.
6. Large results must not be unconditionally stuffed back into the model context; the inline upper limit, preview strategy, and artifact strategy must be clearly defined through `resultBudget`.
7. After adding or modifying a tool, you must add tests to at least cover the completeness of the contract statement, registry `toContracts()` projection, critical success path and critical failure path.

## Tool Matrix

| Tool | Model Visible Name | Model Visible Range | Main Side Effects | Default Read Only | Concurrency Safety | Result Budget |
| --- | --- | --- | --- | --- | --- | --- |
| Read | `Read` | Main agent, Explore | File reading, read cache update, image/PDF meta message can be attached | Yes | Yes | No disk placement, internal self-limiting |
| Write | `Write` | Main Agent | Create or completely overwrite files, update read cache, file history, LSP/IDE notifications | No | No | 100000 chars |
| Edit | `Edit` | Main Agent | Exact string replacement, update read cache, file history, LSP/IDE notifications | No | No | 100000 chars |
| Bash | `Bash` | Main agent | Child processes, sandbox, cwd, background tasks, possible reading and writing of networks and systems | Dynamic judgment by command | Read-only commands are safe | 30000 chars |
| Glob | `Glob` | Main agent, Explore (temporary) | Filename and path pattern matching | Yes | Yes | 100000 chars |
| Grep | `Grep` | Main agent, Explore (temporary) | File content regular search | Yes | Yes | 100000 chars |
| WebFetch | `WebFetch` | Main agent | Network GET, secondary model processing, binary download | Yes | Yes | 100000 chars |
| WebSearch | `WebSearch` / Internal `web_search` | Main agent, Explore | Internal model request trigger provider side server-side web search | Yes | Yes | 100000 chars |
| AskUserQuestion | `AskUserQuestion` | Main Agent | User Interaction, Permissions UI Collect Answers | Yes | Yes | 100000 chars |
| Subagent | `Agent` / `Task` | Main agent | agent runtime, background tasks, worktree, transcript, side effects of delegated tools | Orchestration layer is, read-only needs to be dynamically calculated according to sub-tools | Orchestration layer is, write conflicts are managed by sub-tools and task runtime | 100000 chars |
| Workflow | `Workflow` | Main agent (only called after explicit user opt-in) | workflow run, sub-session, background runner, session-scoped script copy, workspace side effects of orchestrated agents | No | No | Small results, status go workflow tables |
| EnterPlanMode | `EnterPlanMode` | Main Agent | Request user consent and switch session mode to plan | No | No | 100000 chars |
| ExitPlanMode | `ExitPlanMode` | Main Agent | Submit plan, request user consent and exit plan mode | No | No | 100000 chars |
| TodoRead | `TodoRead` | Main agent | session todo status reading | Yes | Yes | 100000 chars |
| TodoWrite | `TodoWrite` | Main agent | session todo state replacement | Yes, session-only | No | 100000 chars |

## Implementation orientation of PixCode

These documents only define the semantics of the tool layer and do not require all capabilities to be implemented at once. Prioritize stable contracts and testing during implementation:

- The file tool first implements the read-before-write constraint of `Read -> Edit/Write` and prevents concurrent modification of mtime/content.
- The search tool retains the two direct tool implementations of `Glob/Grep`. Currently used by default
  embedded search branch: both the main agent and the `Explore` sub-agent tool pool hide direct `Glob/Grep`,
  Repository searching is taken over via the Bash `find` / `grep` function. Windows CMD or legacy shell fallback
  When the Bash function cannot be injected, return to the non-embedded/direct branch and expose `Glob/Grep`.
- Bash first implements parameter array, cross-platform shell adapter, permission declaration, timeout, cancellation, output truncation and sandbox interface, and then gradually adds complex parsing.
- WebFetch first implements explicit network adapter, domain name permissions, redirect security policy, cache and large content budget.
- WebSearch currently uses client tool wrapper: the main request only exposes the ordinary `WebSearch` client tool, and the handler internally initiates a model request containing only provider-native `web_search`; the adapter is only responsible for internal native helper mapping and does not restore HTML crawling.
- AskUserQuestion first implements non-blocking session status, resumable pending prompt and SDK/TUI unified output.
- Subagent first implements agent definition registry, tool pool resolver, isolated execution context, background task, transcript/resume and trace propagation, and then considers fork, worktree, remote and teammate.
- Todo has implemented session store persistence, tool contract, TUI/PixCode app-server plan projection, resume context injection and compact summary with todo status; subsequent changes should keep these projections only consuming runtime/session events and not directly reading storage.
