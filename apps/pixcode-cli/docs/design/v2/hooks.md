# PixCode CLI Hooks Design v2

## Document positioning

This article is the v2 plan of hooks capability, with a maturity level of `L3 Implementation Contract`. It defines events, configuration, runtime boundaries, permission interactions, observability and testing requirements, and interacts with the root
`docs/hooks-runtime-contract.md` collectively serves as the acceptance basis for the existing 7 events.

The goal of Hooks is not to scatter business logic into user scripts, but to provide auditable, cancelable, and testable extension points at the critical security boundaries of the agent loop. The core principles of PixCode still hold: core only expresses intent and does not touch the file system, network, subprocess or environment variables directly; all external I/O is converged through the adapter/port.

## Design trade-offs

use:

- Configuration sources are layered (user/project/local/policy settings, plugin hooks, session hooks, builtin hooks), and hooks config snapshot is captured at startup to avoid behavioral drift caused by implicit configuration modifications in the session.
- Complete event semantics, including `PreToolUse`, `PostToolUse`, `PostToolUseFailure`, `PermissionRequest`, `UserPromptSubmit`, `SessionStart`, `Stop`, `PreCompact`, `PostCompact`, etc.
- matcher is the regular pattern of event-related fields. The tool class event matches `tool_name`, session start matches source, and compact matches trigger.
- The execution layer supports per-hook timeout, abort, progress events, stdout/stderr capture, JSON output, and exit code 2 blocking.
- `onError` of a single Hook (`allow` default/`deny`): When `PreToolUse` Hook itself fails (other non-zero exit, timeout, known field type error), `deny` intercepts the tool call according to exit code 2; for the contract, see `docs/hooks-runtime-contract.md` "stdout, exit code and event effects".
- Decisions have aggregate priorities: deny/block first, ask second, allow second; hook can modify tool input, supplement context, and replace part of tool output.
- Independent hook progress/response event, permission request hook.
- Type-safe hook names, input/output separation, sequence stability, and plug-in-level capability aggregation.
- Security requires workspace trust, managed policy switch, plug-in root isolation, hook deduplication, and Windows shell/path processing.

Not used:

- Default shell string commands, too many first-version events, and hooks are scattered directly in the UI/AppState layer.
- The hook implicitly changes the state through mutable output; PixCode needs to be event-based and schema-based to avoid the output contract relying on object reference conventions.

## Design goals

1. Provide key expansion points of the NL->Code main link: user input, before and after tool execution, permission request, session start/end, before stop, and before and after compression.
2. All hook inputs and outputs have runtime schema, and do not only rely on TypeScript types when crossing process, configuration, plug-in, and SDK boundaries.
3. Hook execution must carry and propagate `traceId`, `sessionId`, `turnId`, `toolCallId`.
4. The side effects of the hook itself are converged through adapters such as `HookExecutionPort`, `HttpClient`, and `ExecutionPort`.
5. The hook result can affect the agent behavior, but it must pass explicit `HookDecision` and cannot directly modify the core internal state.
6. Hook progress, results, failure and blocking all enter the session event stream, and the UI only consumes projection.
7. The first version avoids adding `PIXCODE_` environment variable. Configure through config file, CLI/session override or SDK injection.

## non-target

- The first version does not add new Hook events beyond the existing 7 events.
- The first version does not implement prompt hook, agent hook, file watcher hook, and worktree hook.
- The first version does not implement `if`, `once`, `asyncRewake`.
- The first version does not allow hooks to bypass plan mode, explicit deny rule, sandbox or tool contract.
- The first version does not inject large hook output directly into the model context.

## P0 event collection

| Event | Trigger point | Blockable | Modifiable | Model visible output |
| -------------------- | ----------------------------------------------------------------- | ------------------ | --------------------------------- | --------------------------------------------------- |
| `SessionStart` | Before the first round of prompts after session creation, resume, and fork; after each compaction | No | Session context can be appended | Yes, subject to budget restrictions |
| `UserPromptSubmit` | Before user input enters the turn | Yes | Context can be appended without changing the original user text | Yes, limited by budget |
| `PreToolUse` | After tool input schema verification, before permission check | Yes | Can replace the complete tool input | Can append context, attachment after batch |
| `PermissionRequest` | permission service returns before ask, broker UI | Yes | Can allow, deny or replace full input | No, except rejection reason |
| `PostToolUse` | When the tool is successful and the result is not an error, the result is returned before the model | No | Context can be appended; P1 supports replacement output | Yes, attachment after batch; Hook stdin gets complete `tool_response` |
| `PostToolUseFailure` | After tool failure (see "Definition of Failure" below), before error returns to the model | No | Recovery context can be appended | Yes, attachment after batch |
| `Stop` | turn is about to complete | Yes, you can request to continue a round | You can add feedback context | Yes |

### Definition of failure

Each tool call generally runs only one of `PostToolUse` and `PostToolUseFailure` (for exceptions, see the last item in this section). The following two situations are considered failures and run `PostToolUseFailure`:

- Execution errors: handler throws errors, timeout, cancellation, handler returns `{ result: false }`, and serialization throws errors.
- The handler returns normally, but the result is an error result. The decision function is `isToolOutputError(toolName, output)` (`core/src/tool/executor/errors.ts`). `is_error` of tool_result also uses this function, so there will be no inconsistency between the two places:
  - When outputting with boolean `isError` / `is_error`, press this value. MCP returning `isError: true` falls into this category.
  - Bash determines based on command semantics: a non-zero exit counts as a failure, but a semantically non-error exit does not count (for example, grep, rg exiting with 1 means "No matches found"). Hard timeouts and cancellations (`interrupted: true`) also count as failures.
  - Other outputs do not count as failures.
- The two events that return results before execution will not run: PreToolUse denial, permission denial, input verification failure (including input after Hook rewriting). `is_error` is still true for these results, and the mailbox is not delivered here.
- Hook input for the second case: `error.message` is the tool_result text seen by the model (e.g. `Exit code 1\nls: …`), `error.type` is `tool_execution_failed`, `isInterrupt` is `false`. There is no `toolResponse` in the input; Hooks that require structured output read `error.message` instead.
- Tool result bytes, `is_error`, UI and events are unchanged; only Hook events and attachment headers (`PostToolUseFailure:<ToolName> hook additional context: …`) change.
- The built-in session mailbox (`PIXCODE_MESSAGE_ENABLED=1`) registers both `PostToolUse` and `PostToolUseFailure`, both of which queue messages as guides. Error results and execution errors are delivered as usual, without waiting for the next successful call or `Stop`.
- Exception: When an error occurs in the steps after the Hook is run (such as writing result events, registering background tasks, and official CUA frame verification), the catch path will run `PostToolUseFailure` again. At this time, the same call first runs `PostToolUse` or `PostToolUseFailure`, and then runs `PostToolUseFailure`; the model only sees the Hook attachment of the catch path. This situation is rare and will not be dealt with now.

Implementation status:

- contract/config schema/runner only declares and supports: `SessionStart`, `UserPromptSubmit`, `PreToolUse`, `PermissionRequest`, `PostToolUse`, `PostToolUseFailure`, `Stop`.
- Accessed tool executors: `PreToolUse`, `PermissionRequest`, `PostToolUse`, `PostToolUseFailure`.
- At this stage, the runtime main link access is completed: `SessionStart`, `UserPromptSubmit`, `Stop`, and the model visible behavior of `PreToolUse.additionalContext` is completed.

P1 Consider again:

- `PreCompact` / `PostCompact`
- `SubagentStart` / `SubagentStop`
- `ModelRequest` / `ModelResponse`
- `ConfigChange`
- `CommandExecuteBefore`

## Hook configuration draft

`RuntimeConfig` adds `hooks` candidate fields:

```json
{
  "hooks": {
    "enabled": true,
    "timeoutMs": 60000,
    "maxOutputBytes": 32768,
    "events": {
      "PreToolUse": [
        {
          "matcher": "Bash|Write|Edit",
          "hooks": [
            {
              "type": "process",
              "command": "node",
              "args": ["scripts/check-tool.mjs"],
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

Configuration principles:

- `events.<event>[]` is a matcher list, the order is stable.
- `matcher` is a regular string. Omitting a field or passing an empty string means matching all triggers of the current event. Non-empty strings are matched as is, and tool class events match the tool name.
- P0 persistence configuration supports two types of hooks: `process` and `command`; in-memory `callback` is only used as core/SDK injection capability and does not write configuration.
- `process` must use `command + args[]`, executed through the spawn/execFile semantics of the adapter, and does not default to shell splicing.
- `command` uses explicit shell execution mode, mainly compatible with Claude Marketplace; Windows shell/path fallback is taken care of by ExecutionPort.
- `enabled` of each hook defaults to `true`; `enabled:false` must be skipped before Runner registration.
- `command.async:true` uses fire-and-forget semantics, stdout cannot block, modify input or inject context; background completion/failure still needs to record lifecycle events.
- Process hook input comes in via stdin JSON, stdout is parsed into hook output, and stderr goes into diagnostics and hook result events.
- Configuration merging inherits existing priorities: system < user < project < session < env < CLI. P0 does not declare an environment variable entry.

## Hook input contract

All hook inputs inherit the base fields:

- `hookEventName`
- `sessionId`
- `turnId`
- `traceId`
- `cwd`
- `mode`
- `agentName`
- `timestamp`

Event-specific fields:

- `PreToolUse`: `toolCallId`, `toolName`, `toolInput`, `riskLevel`, `sideEffectScope`
- `PermissionRequest`: `requestId`, `toolCallId`, `toolName`, `toolInput`, `reason`, `riskLevel`, `sideEffectScope`
- `PostToolUse`: `toolCallId`, `toolName`, `toolInput`, full `toolResponse`, `toolResultPreview`, `artifactRefs`
- `PostToolUseFailure`: `toolCallId`, `toolName`, `toolInput`, `error` (`{ message, type }`; stdin compatible field `error` is a message string), `isInterrupt`. There is no `toolResponse`, see "Definition of Failure"
- `UserPromptSubmit`: `prompt`, `attachmentsSummary`
- `SessionStart`: `source`
- `Stop`: `responsePreview`, `toolCallCount`

The model side still only receives tool results subject to the result budget; Hook compatible boundaries pass the complete structure according to Claude Code
`tool_response`. `toolResultPreview` and artifact references are reserved as PixCode extensions and cannot be replaced
`tool_response`.

## Hook output contract

P0 uses a unified JSON output:

```json
{
  "continue": true,
  "reason": "optional human-readable reason",
  "suppressOutput": false,
  "systemMessage": "optional user-visible message",
  "hookSpecificOutput": {
    "hookEventName": "PreToolUse",
    "permissionDecision": "allow",
    "updatedInput": {}
  }
}
```

Event specific output:

- `PreToolUse`
  - `permissionDecision`: `allow | ask | deny`
  - `permissionDecisionReason`
  - `updatedInput`: completely replaces input and must be re-verified by the tool input schema. The original input of the model must first pass through JSON Schema and
    Runtime schema will run PreToolUse, so the hook cannot correct unqualified original input (root directory `docs/model-tool-call-validation.md`).
  - `additionalContext`
- `PermissionRequest`
  - `decision.behavior`: `allow | deny`
  - `decision.updatedInput`
  - `decision.permissionUpdates`
- `UserPromptSubmit`
  - `additionalContext`
  - `continue: false` means blocking this prompt.
- `SessionStart`
  - `additionalContext`
- `PostToolUse` / `PostToolUseFailure`
  - `additionalContext`
- `Stop`
  - `continue: false` or no output returned indicates that turn can end.
  - `continue: true` with `additionalContext` means to inject feedback into the next round of model requests.
  - `continue: true` without `additionalContext` is treated as a no-op to avoid empty loops.

Non-JSON stdout does not enter the model context at P0 and is only logged as a hook diagnostic event. Unknown JSON field
Ignoring it will not cause the entire Hook to fail; known field type errors are still classified as single Hook contract violations.

### Event-aware semantics

The `continue` field cannot be interpreted as the same action in all events:

- `UserPromptSubmit continue:false`: Block the current prompt, do not write user messages, do not initiate model requests, and return hook reason.
- `PreToolUse continue:false`: blocks the current tool, equivalent to hook deny.
- `PermissionRequest continue:false`: Deny the current permission request, equivalent to hook deny.
- `PostToolUse` / `PostToolUseFailure continue:false`: P0 does not block the completed tool and only records the hook blocked event and reason.
- `SessionStart continue:false`: P0 ignores blocking and only records blocked diagnostic; the session can still continue.
- `Stop decision:"block"`: Continue to the next round of model requests only if reason or `additionalContext` exists.
- To be compatible with existing PixCode configuration, `Stop continue:true` and `additionalContext` exists will also continue to the next round.

## Decision priority

Tool execution path:

1. `ToolExecutor` verifies the original input.
2. `HookRunner.run(PreToolUse)`.
3. If any hook returns deny, the tool will not be executed and hook blocked and tool error will be recorded.
4. If the hook returns updatedInput, use the complete replacement input and re-verify the schema.
5. `PermissionService.checkPermission` executes static policy on valid inputs.
6. Explicit deny rule, plan mode write ban, tool contract hard guard cannot be bypassed by hook allow.
7. If you need to ask, `PermissionRequest` hooks interact with broker **Concurrent Racing** (see details
   `permission-responder-race.md`): The broker's response channel is established first, and the hook chain is started at the same time.
8. The decision that comes first takes effect: hook allow/deny/modify. If it comes first, it will close and abort broker waits; after the user
   If the broker response arrives first, it will close and abort the hook chain. If the hook is not decided or fails, it will be treated as a withdrawal, leaving only the broker.
   One-sided waiting. Hook decisions are no longer guaranteed to answer before the user; a force rejection that cannot be bypassed by the user is required.
   `PreToolUse` deny or permission deny rule expression.
9. Run `PostToolUse` when the tool succeeds and the result is not an error; run `PostToolUseFailure` when it fails (see "Definition of Failure"). Generally only one of the two is run. For exceptions, see "Definition of Failure".

Aggregation rules:

- deny/block > ask > allow > passthrough.
- When multiple `updatedInput` is used, the "last valid full replacement input" is applied in execution order. If subsequent verification fails, it will be attributed to hook contract violation and the tool will not be executed.
- Multiple `additionalContext` of the tool Hook are kept as multiple items in hook order and are not spliced. Life cycle Hook (`SessionStart` / `UserPromptSubmit` / `Stop`) still combines multiple items into one `hook_context`, each with `#n` number.
- Each context of tool Hook (`PreToolUse` / `PostToolUse` / `PostToolUseFailure`) is written as
  `<Event>:<ToolName> hook additional context: <context>`, ranked in this batch as `tool_hook_context` attachment
  After tool result, before other batch prompts; group by tool result order, with the same tool Pre in front. tool_result only contains the original text of the tool,
  Hook text does not account for the tool result budget, nor does it enter the `tool_call_result` event. PreToolUse is rejected, Hook verification fails after rewriting,
  Early failures such as permission denial also only bring attachments. Attachments are persisted with history, and are combined with the same batch of attachments into the same system under MCS. microcompact only clears the tool result, not the `tool_hook_context` attachment.
- Each context of a tool Hook is counted separately, with an upper limit of 10,000 characters; life cycle Hooks are not subject to this limit. Use as is if the upper limit is not exceeded.
  If the entire session artifact is exceeded, `<context>` is replaced with `<persisted-output>` Shell: original text size, complete file path,
  Preview of the first 2KB (same format as Bash download result). When writing fails or there is no artifact store, the first 10000 characters are retained, followed by
  `\n\n[Hook additionalContext truncated at 10000 chars — persist-to-disk failed: <reason>]`. official CUA Frame credentials filtering
  Executed before downloading, the filtered context does not write files.
- `Stop` allows up to 3 consecutive runs; after exceeding the limit, it will be forced to end and record hook diagnostic to avoid infinite loops caused by hook configuration.

## Runtime architecture

Module boundaries:

- `packages/contracts/src/hooks/`
  - hook event enum
  - hook input/output JSON schema
  - hook config schema
  - hook result/error type
- `packages/core/src/hooks/`
  - `HookRunner`
  - `HookRegistry`
  - matcher resolver
  - decision aggregator
- `packages/adapters/src/hooks/`
  - `NodeProcessHookExecutionAdapter`
  - Follow-up `HttpHookAdapter`
- `packages/bootstrap`
  - Assemble hook registry and adapter from config
  - Inject `HookRunner` into `AgentRuntime`

Core Boundary:

- core does not directly `spawn`, does not directly read config file, and does not directly read `process.env`.
- process hook uses existing execution adapter or dedicated `HookExecutionPort`, both must support timeout, abort, output truncation, cwd, Windows executable resolution.
- The hook runner only returns the structured `HookRunResult` and does not directly write the UI.
- Runtime lifecycle hooks are triggered uniformly through `packages/core/src/runtime/methods/hooks.ts` to avoid hook calls being scattered throughout the turn loop.
- The additional context of the lifecycle hook injects message history with synthetic user/system reminder; the original user text is not modified by the hook. See the next section for writing libraries and locations.

### Life cycle Hook context persistence

The additional context of `SessionStart`, `UserPromptSubmit` and `Stop` is `hook_context` to hide reminders.
It writes the library first, and then enters the message history and current round of requests. Cold recovery is played back at the original position, so the hot request and the request prefix after cold recovery are the same.

| Source | When to run | When to write the library | Location |
| -------------------------------- | -------------------------------------------------------------- | ---------------------------- | -------------------------------------------------------------------------------------- |
| `SessionStart` `startup` | After the first round of context initialization | After the first round of session writing to the library | Before the first round of input |
| `SessionStart` `resume` / `fork` | `resumeFromStore` | After the next round of session writes to the library | Before the next round of input; the input of the notification class round has been written to the library before the start of the round, then it is ranked after the input |
| `SessionStart` `compact` | After each compaction generates a summary and before submission (manual, auto, reactive) | The same submission as the compaction output | The last item of the compaction attachment (boundary, summary, retained tail, after attachment) |
| `UserPromptSubmit` | Before user input is written (can be blocked) | Collection of attachments input for the first time in this round | After prompt, after attachments are input in this round, and before pre-request announcement (instructions/session_context/date) |
| `Stop` | Before preparation ends | Immediately | After this assistant |

rule:

- The startup / resume / fork results of `SessionStart` are first put into the write-to-be-written slot in the runtime memory, and are not directly written to the library. Reason: The session line has not been created during startup; resume only opens the session, and writing the library will add one more line each time it is opened.
  In the next round, the slot to be written is submitted after the session writes the library (`ensureSessionPersisted`): write the library first, and then enter the history.
  The library is not written when the session is only opened and no messages are sent. When the runtime is released, the slots to be written are discarded together.
- Each runtime only runs `startup` / `resume` / `fork` once, so multiple resumes of the same runtime will not write repeatedly.
- Before submitting a slot to be written, first find the most recent one in the current history from back to front. `SessionStart hook additional context: ` beginning `hook_context`.
  If the two texts are word-for-word identical, discard the content to be written, and do not write it into the library or history; if they are different, submit it as usual. The judgment only relies on history and does not add new states.
  - Reason: The runtime is released when the resident pool is idle for 10 minutes, and a resume will be run every time the concurrent message is restarted. If a hook with unchanged output is written every time, the context will continue to accumulate.
  - The comparison is placed at the time of submission, not during temporary storage: a rewind may occur between restarting and the next round, cutting off the most recent one; the history at the time of submission is the history actually sent to the model in this round.
  - The slot to be written is not in the history before submission, and submission is before this round of requests, so the same content will not enter any request.
  - The output of hooks that are different each time (such as time and git status) will still be re-written each time, relying solely on deduplication without any additional strategies.
- The slot to be written only retains the latest non-empty result.
- `fork`: When the sub-session does not have any input after the fork prompt (prompt, notification, etc. are not user lines that hide reminders), use `fork` every time it is opened; use `resume` after the first input. Launched from history without saving state.
  The startup context copied from the parent session is retained; when the body of `fork` is the same as it, it is no longer written according to the above rules.
- `compact`:
  - Not limited to running each runtime only once, every compaction is run.
  - Go through workspace hook admission first like other sources: call `activate("compact")` every time, re-evaluate the Trust status, and report a `WorkspaceHookAdmissionUpdated` session event.
  - Run after abstract generation and before submission. The result is used as the last item of the compaction attachment, submitted at the same time as the boundary, summary, and attachments, and is included in the post-compression token.
    It cannot be written separately after submission: an error in that step will treat the submitted compaction as a failure, and the compacted token will not count as it.
  - The auto/reactive compaction in the middle of a round directly uses the compressed entries to continue the current round of requests, and will bring them with the next request.
  - Same deduplication: Compare it with the latest SessionStart context in the retained part after compression, if it is the same, it will not be written. In the compressed history, only the retained part may contain the SessionStart context.
    Manual compaction does not retain the tail, so it is always written; only auto / reactive may not be written due to duplication removal.
  - When the hook has results (including not writing due to duplication), the unsubmitted startup / resume results will be discarded after the compaction submission is successful; if there are no results, they will be retained and submitted as usual in the next round.
  - Hook is run before submission: the hook has already been run when submission fails; auto retry will run it again.
  - The user stops while the hook is running: press cancel to end, and the compaction will not be submitted.
    Reason: The hook runner treats cancellation as a single hook failure and does not throw an error; the cancellation must be checked again after the hook returns, otherwise the compaction will still be submitted.
- The context of `UserPromptSubmit` is only written when the attachment collection is entered for the first time in this round, and is no longer written for the collection after the tool batch.
- The context of `UserPromptSubmit` is after prompt, and will be deleted together when rewind/retry switches to this prompt.
  The context of `SessionStart` before prompt will be retained; SessionStart will no longer run when the same runtime is rerun, so there will be no duplication.
- The first request of a new round of notifications (task notification, subagent reply) does not collect input attachments, and `UserPromptSubmit` is not run in this type of round.
- Pre-upgrade sessions: contexts that were previously only in memory cannot be retrieved. The prefix will change once when the old session is cold restored for the first time, and then stabilize.

Known limitations:

- When prompt has been written to the library, but this round ends before the first input attachment collection (model creation fails, aborted), the `UserPromptSubmit` context of this round is not written. retry will rerun the hook and will not be affected.
- In the `compact` SessionStart run by auto/reactive compaction in the middle of a round, the Hook summary line is hung in the current round in the real-time interface, and in the next round after cold merging. Only affects the interface and does not affect model requests.

## Session Events and Observations

Added session event:

- `hook_run_started`
- `hook_run_progress`
- `hook_run_completed`
- `hook_run_failed`
- `hook_run_blocked`

The event payload contains at least:

- `hookRunId`
- `hookEventName`
- `hookSource`
- `matcher`
- `hookIndex`
- `toolCallId` or `requestId`
- `durationMs`
- `outcome`
- `stdoutPreview`
- `stderrPreview`
- `outputBytes`
- `truncated`

Log requirements:

- All hook logs have `traceId`.
- Default logging does not log full `toolInput`, full prompt or keys.
- verbose/debug can log more complete hook I/O via controlled artifacts.
- Hook failure will not crash the entire turn by default, unless the event semantics allow blocking and the hook explicitly block/deny.

## Security and cross-platform

- P0 supports the argv form of `process` and the explicit shell form of `command`; the latter is for Claude Marketplace compatibility.
- Failures in parsing `.cmd` / `.exe`, space paths and cwd under Windows must be handled by the adapter.
- `process` does not default to a shell; only `command` can use shell syntax such as pipes and redirections.
- The cwd of process hook defaults to session working directory.
- The relative path in the hook configuration is resolved according to the directory where the configuration file is located, rather than according to the current process cwd.
-Hook output size must be limited, beyond what goes into the artifact or truncated.
- Hook timeout must cancel the child process and log `hook_timeout`.
- The abort signal must be propagated when the hook is canceled, leaving no pending promise.
- User/project hooks should be connected to workspace trust or equivalent security confirmation in the future; P0 can first require local project configuration to explicitly turn on `hooks.enabled` by default in TUI/CLI.
- Product specifications for Workspace Hook Trust are available in `docs/specs/workspace-hook-trust.md`. The Trust identity (D23) on the CLI side is only calculated by `resolveWorkspaceHookTrustIdentityForWorkspace` in `@pixcode/adapters/config`. It calls the shared resolver of `@pixcode/shared/managed-worktree`. The file port is provided by the adapter. The data root directory follows `PIXCODE_DATA_BASE_DIR` (homedir is used when it is empty). No new environment variables are added. Use location:
  - Runtime snapshot: `createPixCodeApp` first calculates the identity, and then writes it to the snapshot through `createConfig({ workspaceHookTrustIdentity })`;
  - `pixcode hooks trust` command and protocol `workspaceHookTrust/grant`: record keys and policy evaluations use Trust identity;
  - Audit controller: The targets of `requestReview`, `respond`, and `revokeCurrent` have workspaceKey, which is first parsed into Trust identity and then compared with snapshot;
  - Trust reload notification within the same process: active sessions are matched according to Trust identity, and its managed worktree session will also be reloaded after the source warehouse is granted; cross-process notification is the responsibility of the Host.
- Security Revision counts by snapshot's Trust identity. The source repository shares the same revision key as its managed worktree.
- The external field only sends the key of the workspace to which the session belongs (remote = identity; local = the workspace key passed in by the protocol entry, the managed worktree session is the project key, and the independent CLI defaults to the working directory), including `WorkspaceHookAdmissionUpdated.workspaceIdentity`, the `workspaceIdentity` of the audit request, and the V4 projection derived from them. Trust identity is only used for Trust record reading and writing, policy evaluation, Security Revision counting and snapshot internal comparison. The review binding and the command route are matched according to the workspaceKey; the workspaceKey brought back by the command target is parsed by the controller into the Trust identity and then compared with the snapshot.

## Implementation phase

### Phase 1: Spec + Contract

- Add this document.
- Define hook event, config, input/output, and result schema in contracts.
- Add `hooks` to the config schema; it will not be executed if it is not configured. The configuration must explicitly set `hooks.enabled:true`.
- Added config parser and schema tests.

### Phase 2: Core Runner

- Implement matcher resolver and decision aggregator.
- Support in-memory callback hooks to facilitate unit testing and subsequent access to SDK/PixCode app-server.
- Access `PreToolUse`, `PermissionRequest`, `PostToolUse`, `PostToolUseFailure` in `ToolExecutor`.
- Added hook session events.

### Phase 3: Runtime Lifecycle Hooks

- Save the same `HookRunner` in `AgentRuntime` for sharing between tool executor and runtime lifecycle.
- Access `SessionStart`: triggered after context initialization and before the first user prompt enters the model; `source=startup|resume|fork|clear|compact`.
- Access `UserPromptSubmit`: Triggered before user input is converted into message history; can be blocked, context can be appended, and the original prompt is not allowed to be modified. The additional context is written after prompt.
- Access `Stop`: no client-side tool call and ready to be triggered before complete; feedback can be injected to continue the next round.
- Added focused unit tests and headless runtime tests for lifecycle hooks.

### Phase 4: Runtime Diagnostics + Hardening

- hook lifecycle events to complete stdout/stderr preview, output bytes, truncated, and duration.
- The process hook relative path is resolved according to the configured source directory; if the source is unknown, it is resolved according to the session working directory.
- Added tests for timeout/cancel, invalid JSON, exit code 2, and stop continuation limit.

### Phase 5: Process Adapter

- Implement Node process hook adapter.
- Supports stdin JSON, stdout JSON, stderr diagnostics, timeout, abort, and output truncation.
- Profile hooks can actually be run.

### Phase 6: User-Facing Integration (Desktop/Web sharing settings page completed)

- Settings page lists user/project configurations, legacy import-only configurations, and enabled/disabled plugin hooks.
- The settings page supports adding, editing, deleting, starting and stopping items one by one, and legacy one-click import; writing back only modifies `.pixcode/config.json`.
- After modifying the configuration, the deferred draft session will be discarded and the new runtime snapshot will be used for the next send.
- TUI progress and recent execution results remain as future enhancements.

### Phase 7: Expanded Events

- Access compact hooks.
- Evaluate HTTP / prompt / agent hook; shell command and plugin hook completed.

## Testing requirements

Phase 1:

- config schema accepts legal hooks configuration and rejects unknown hook events, illegal hook types, and non-array args.
- config merge keeps priorities stable.
- The default configuration does not enable any hooks.

Phase 2:

- `PreToolUse` deny prevents tool from executing and emitting hook/tool ​​events.
- `PreToolUse` updatedInput will be re-verified. Illegal input will fail and the tool will not be executed.
- hook allow does not override explicit deny rule and plan mode.
- `PermissionRequest` allow skip broker and execute tool.
- `PermissionRequest` deny does not execute the tool and removes pending permission.
- `PostToolUse` additionalContext is entered into the next model request as an attachment after the tool batch, and the tool result is not changed.
- abort will cancel the waiting hook.

Phase 3:

- `SessionStart` is run only once before the first turn, and the resume source is distinguishable.
- `UserPromptSubmit continue:false` blocks before writing user messages and making model requests.
- The `additionalContext` of `UserPromptSubmit` / `SessionStart` will enter the next model request.
- The contexts of startup, `UserPromptSubmit`, and `Stop` remain the same verbatim and in the same position before and after cold recovery; when each source returns the same piece of static text (built-in design plug-in), each request after cold recovery is verbatim the same as the hot state.
- The context of resume is written before the next round of prompt; no message is sent after resume; no message is repeated after multiple resumes; when the next round is a notification round, it is written after the notification.
- Only one `UserPromptSubmit` context is written for a round with tool calls.
- If the context of startup / resume / fork is the same as the latest SessionStart context in the history, it will not be written; if they are not written at the same time; it will be written as usual when rewind cuts off the latest one after restarting.
- Fork a subsession using `fork` before the first input and `resume` after.
- `compact` is run after all three types of compactions: manual, auto, and reactive; the context is the last item of the compaction attachment, is submitted at the same time as the compaction output and is included in the post-compression token; it is not written when it is the same as the latest one in the retained part; when there is a result (including not writing due to duplication), the startup / resume context to be written is discarded, and it is retained when there is no result; compaction is not submitted when the hook is stopped during running.
- A copy of the static text's SessionStart is written back after three types of compaction. There is only one copy in the compressed request. The request remains unchanged after cold recovery.
- The submitted SessionStart context does not remain in the pending writing slot: after being replaced by the summary, another copy will not be written when there is no compact result.
- Do not leave duplicate hook context after retry.
- `Stop continue:true + additionalContext` will continue a round of model requests and is protected by the upper limit of consecutive times.
- `PreToolUse additionalContext` The tool success, failure and rejection paths are entered as attachments after the tool batch into the next model request.

Phase 4:

- Hook lifecycle events include stdout/stderr preview, output bytes, truncated, and duration.
- `Stop` continuation records diagnostic when it exceeds the upper limit, and the turn ends normally.
- abort will cancel the waiting lifecycle hook.

Phase 5:

- process hook stdin receives structured JSON.
- stdout legal JSON is parsed; non-JSON stdout only records diagnostic and does not cause the hook to fail.
- stderr only enters the model context as a reason when Hook blocking (exit code 2) or `onError: deny` fails to deny the tool, see the root directory for the text
  `docs/hooks-runtime-contract.md`; in other cases, only diagnose.
- timeout kills the child process and records `hook_timeout`.
- Windows paths, `.cmd`, and space paths are at least simulated by adapter unit tests.

Phase 6:

- TUI can show hook running/completed/blocked.
- session resume does not repeatedly execute historical hooks.
-Hook events can be associated to the corresponding turn/tool ​​call by traceId.

## Proposed first batch of commit splits

1. `docs: add hooks v2 design`
2. `feat(contracts): add hook schemas and config contract`
3. `feat(core): add hook runner and in-memory callbacks`
4. `feat(core): wire tool lifecycle hooks`
5. `feat(core): wire runtime lifecycle hooks`
6. `feat(adapters): add process hook execution adapter`
7. `feat(cli): surface hook progress in TUI`

## Key decisions

- The first version of PixCode uses full event semantics and deny > ask > allow decision priorities, while using typed hook names and stable ordering.
- `process` is preferred across platforms; `command` is retained as an explicit shell-compatible form, distinguished by type.
- The hook does not directly modify the core state, but only returns explicit decision/context/input replacement.
- Permission hook does not replace the permission system, but only provides automatic decision-making entry in the `ask` stage.
- All hook I/O must be observable, cancelable, testable, and hung on the same trace chain.
