#Permission Broker Design v2

## background

The early permission layer can already determine a tool call as `allow`, `ask` or `deny`, but `ask` can only generate the `permission_requested` event, and then the tool is regarded as denied. The current check confirms that the gap has been implemented: core will hand over `ask` to `PermissionBrokerPort` to wait for client selection, and continue or terminate tool execution according to `allow`, `modify`, `deny`, `escalate`.

The first version of permission memory only supports project-level rules. The user side only exposes:

- `Allow once`: This tool call passes and no rules are written.
- `Always allow in this project`: Write the permission ruleset of the current project, and then pass it directly when the same project hits the rule.
- `Deny`: Deny this time, no rules will be written.

The first version does not perform session-level and global-level persistence, nor does it display the scope list in the approval UI. If you want to support user/global settings in the future, you can extend the new destination without changing the `Allow once` semantics.

v2 explicitly separates `PermissionService` and `PermissionBroker`:

- `PermissionService` only makes synchronization policy judgment: returns `allow`, `ask`, `deny` based on mode, tool capability, allow/deny rules, risk level and side effect range.
- `PermissionBroker` only handles asynchronous client negotiation: issuing `ask` requests to clients, waiting for `allow`, `deny` or `modify`, and supports cancellation, timeouts and observable events.
- `edit` permission mode is a narrow automation variant of `build`: project deny/ask, project allow and allowedTools are still processed according to the existing priority; if the tool capability declares `permission: "edit"` and the side effect scope is `workspace`, the synchronization decision is directly `allow`; other operations fall back to the `build` strategy.

## Current implementation verification

Time for this round of verification: 2026-05-08. The following main lines have been implemented and should not be repeatedly constructed according to the "broker to be implemented":

- Contract: `packages/contracts/src/interfaces/permission.port.ts` defines `PermissionBrokerPort`, `PermissionBrokerRequest`, `PermissionBrokerResult`, project-level `PermissionUpdate` and `PermissionRuleset`.
- Core service: `packages/core/src/permission/service.ts` is responsible for synchronizing `allow` / `ask` / `deny` judgments, and supports project `allow` / `ask` / `deny` rule matching.
- Core broker: `packages/core/src/permission/broker.ts` provides the default fail-closed `DenyPermissionBroker` and the checkable and manually resolveable `ManualPermissionBroker`, covering pending, timeout and abort cleanup.
- Tool executor: `packages/core/src/tool/executor.ts` issues `permission_requested` on `ask`, waits for broker or `PermissionRequest` hook, issues `permission_resolved`, supports `allow` execution, `modify` replacement of full input, `deny` structured failure, `escalate` failure, and `permissionUpdates` written to project permission ruleset.
- Runtime/TUI: `packages/core/src/runtime/agent-runtime.ts` injects broker into executor; `packages/tui/src/app-permission.ts` uses queued approval UI, supports `Allow once`, `Always allow in this project`, `Deny`, and reuses the same broker channel for `AskUserQuestion` to display clarification questions. TUI registers the approval entry to the broker of `packages/cli/src/tui-prompt-handler.ts` via `registerPermissionRequester` when mounting, and logs out when uninstalling; the entry does not switch with a single submission, so busy input, continuation after resume, queued input, notification-driven round and background session (`CreateSession` / `ForkSession` are built to reuse the same broker, see [Conversation Tool Design 0.5](../../../../../docs/architecture/pixcode-app-control-design.md)) can all reach the same approval queue. Fail closed when not registered.
- TUI rendering: Ordinary approval prompts give priority to displaying the `description` in the tool input as a user-readable description; the command class input preview only displays the `command` value, not the complete JSON, nor the risk/mode policy metadata in the panel. Instructions and command previews must be word wrapped by the current panel width and expand the panel height by the number of rendered lines to avoid permission text covering decision options or help lines in narrow terminals.
- PixCode app-server: `apps/pixcode-cli/packages/bootstrap/src/pixcode-protocol-entrypoint.ts` is injected into PixCode app-server broker, and ordinary tools are converted into `Allow once`, `Always allow in this project` or `Deny` through PixCode app-server `requestPermission`; project allow will return `permissionUpdates` Leave it to core to write the current project ruleset; `AskUserQuestion` currently goes to `pixcode.dev` to elicitation extension requests.

Existing tests cover:

- `packages/core/tests/permission-broker.test.ts`: pending request, client resolution, timeout cleanup, abort cleanup.
- `packages/core/tests/permission-service.test.ts`: Permission judgment for build/plan/yolo mode, project rules, and user-interaction tool.
- `packages/core/tests/tool-executor-trace.test.ts`: no broker fail closed by default, execution after broker allow, project `permissionUpdates` placed and hit by subsequent calls, broker `modify` replaces input, hook allow/deny.
- `packages/core/tests/runtime-tool-loop.test.ts`: runtime waits for broker approval before executing the side-effecting tool, and ensures that `permission_resolved` is earlier than `tool_call_started`.
- `packages/cli/tests/cli.unit.test.ts`: After registration, TUI `submitPrompt`, `sendInput` and approval requests outside the round are all connected to the runtime permission broker, and fail-closed when not registered.
- `packages/tui/tests/tui.unit.test.ts`: TUI approval UI, project allow update, Esc/close/cancel and other interaction paths.

Remaining boundaries: session/global-level permission ruleset is still not within the scope of the first version; PixCode app-server and TUI currently only expose project-level remember allow, and do not expose reject always; more fine-grained Bash/WebFetch rule suggestions should still be provided by subsequent tool policies.

## Runtime process

Permission process before Tool execution:

1. `ToolExecutor` calls `PermissionService.checkPermission`.
2. Return `allow`: execute tool directly.
3. Return `deny`: record `permission_denied`, tool will not be executed.
4. Return `ask`: record `permission_requested`, followed by `PermissionBroker.requestPermission`
   Concurrent racing with `PermissionRequest` hooks, the decision that comes first takes effect (see
   `permission-responder-race.md`; broker must be established synchronously within `requestPermission` call
   Response channel, clear pending prompt when abort).
5. The client returns:
   - `allow`: record `permission_resolved` and execute the tool with original input.
   - `modify`: record `permission_resolved`, execute tool with `modifiedInput`.
   - `deny`: Log `permission_resolved`, the tool is not executed, and a structured `permission_denied` error is returned.
6. If the client returns `permissionUpdates`, core writes the project permission ruleset before executing the tool and updates the current permission judgment context.

`ask` is not an error state. It is converted into a tool error only when the client refuses, the request times out, the execution is canceled, or the broker itself fails.

## Broker Contract

`PermissionBrokerPort` belongs to the client boundary contract, and the input must contain displayable, auditable, and recoverable information:

- `requestId`: ID of this permission request.
- `sessionId`, `turnId`, `traceId`, `toolCallId`: complete call chain identification.
- `toolName`, `input`: original tool call.
- `mode`, `ruleId`, `reason`: policy source and user visible reason.
- `riskLevel`, `sideEffectScope`: Risk and side effect scope.
- `requestedAt`: the time to enter the pending state.

Return value:

- `decision`: `allow`, `deny`, `modify` or reserved `escalate`.
- `reason`: Optional description on the client side.
- `modifiedInput`: Only `modify` is meaningful and must be entered as a full replacement, not as a patch.
- `permissionUpdates`: Optional project-level rule updates. The first version only supports `addRules`, which is used to express "this project will allow/ask/deny such calls in the future".
- `resolvedAt`: client response time; filled by core by default.

Broker must support `AbortSignal`. If the turn is canceled, the pending permission must also be cleared to avoid hanging promises in the background. The timeout is explicitly passed in by the caller; when no timeout is configured, the broker can always wait for the client.

## Events and status

Event semantics:

- `permission_requested`: recorded before entering the broker, projection adds the request to `pendingPermissions`.
- `permission_resolved`: The client's final reply to `ask`, the projection removes pending; `deny` will mark the tool status as denied.
- `permission_denied`: The synchronization policy directly denies, or the broker cannot enter the pending unrecoverable denial.

Tool status semantics:

- `scheduled` -> `waiting_permission` -> `running` -> `completed`
- `scheduled` -> `waiting_permission` -> `permission_denied`
- Synchronous `deny` can directly enter `permission_denied`

##Default behavior

When there is no client broker, the default broker must fail closed: return `deny` immediately, because the reason is that there is no client with interactive permissions configured. This ensures that headless CLI, tests and background tasks will not wait unbounded.

When the client requires interactive permissions, it should explicitly inject the broker:

- TUI/IDE: Display the request and call the resolver after the user clicks Allow/Deny.
- SDK: Expose requests as events or callbacks, which are replied by the host process.
- Automation: Policy broker can be implemented to automatically allow/deny based on external rules, but `permission_resolved` must still be recorded.

## TUI minimal interaction

As the first version of the interactive client, TUI only implements the minimum available UI requested by `ask`:

- The runtime still waits for the result through `PermissionBrokerPort.requestPermission`, and the TUI does not execute the tool directly.
- The TUI display approval box does not depend on whether the current turn is busy, including `toolName`, `riskLevel`, `sideEffectScope`, `reason` and the truncated `input` preview; when the requested `sessionId` is not the current main session, the source background session is indicated above the approval box.
- Keyboard operations use explicit selection confirmation: the approval box displays `Allow once`, `Always allow in this project` and `Deny`. `Deny` is selected by default; `Up`/`Down` moves between options, `Enter` returns the current option, `Escape` returns `deny`; `Ctrl-C` continues to cancel the current TUI session and clean up the pending through the abort signal.
- `Always allow in this project` returns only project-level `permissionUpdates`. In the first version, tool-only rules can be generated first; finer-grained rules such as Bash/WebFetch will be subsequently provided by tool policy.
- TUI only displays queue leader approval requests at the same time; if subsequent concurrent requests are supported, they should be queued at the TUI layer without changing the broker contract.
- `--prompt`, background tasks and portals without interactive clients continue to use the default deny broker to avoid unbounded waiting.

## Testing requirements

When adding or modifying permission capabilities, at least cover:

- After `ask` the client `allow`, the tool is indeed executed.
- After `ask`, the client `allow` and carries project `permissionUpdates`, the rules are written into the project ruleset, and subsequent rules hit by the same project will no longer ask.
- File editing tools such as `Write`, `Edit`, and `ApplyPatch` are directly allowed in `edit` mode, but Bash, MCP, user interaction, network or system-level operations are not automatically passed due to `edit` mode.
- After `ask` client `modify`, tool receives alternative input.
- After `ask`, the client `deny`, the tool will not be executed and the pending will be removed.
- If there is no broker, it will be rejected by default and will not be suspended.
- Cancellation or timeout will clear the pending and keep the traceId.

## Group session isolation (2026-09)

The project-only restriction above has one scoped extension: a trusted group input initializes `SessionInfo.permission.scope = "session"` before tools execute. Executor rule loading and remembered updates use that session's permission object, never `ProjectPermission`. Initialization drops inherited rules once; subsequent turns and cold resumes keep the task's own grants. Normal tasks without this marker retain project behavior. The marker is protocol metadata, not interpreted prompt text. See the root `docs/permission-project-approval.md` and `docs/bots-feishu-group-collaboration.md` for group authorization and client boundaries.
