# Subagent RespondToCoordinator

## Goal

After ordinary subagents receive coordinator messages sent by main through `SendMessage`, they can deliver replies to the parent runtime through
`RespondToCoordinator` while continuing their original tasks.

## Product Contract

- `SendMessage` remains main-only.
- `RespondToCoordinator` remains child-only, with provider input only `summary` and `message`.
- Child sessions, agent identities, and parent routes are bound by runtime closures; models cannot select or override targets.
- The tool registers only when `taskType === "subagent_child"`, the coordinator port is configured, and it is not disabled by the global
  `toolDisallowlist`; usage guidance appears only with actual tool descriptions.
- Success means only that the response command has synchronously entered the parent runtime command queue, not that the parent model
  has read, accepted, or replied to it.
- When the parent is active, the first model step does not read runtime commands; only when the current turn enters subsequent model steps does
  active-loop read a `priority <= next` command snapshot once before compact and request prepare,
  merging `task-notification` / `subagent-message` in the snapshot with current tool results.
- Active-loop does not rescan queues before compact, MCP initialization, or provider requests, nor continuously consume commands enqueued during snapshot
  processing. Replies missing this snapshot are left for subsequent model steps; if the current turn ends, the
  outer runtime command queue serially starts model-only turns.
- Ordinary `prompt` and target continuation are not consumed by active-loop snapshots and remain in outer queues.
- The parent provider-visible carrier is user-like `<subagent-message>`, with persistence source
  `subagent_message` and visibility `model-only`.
- Synthetic carriers do not display as top-level user messages, do not participate in session titles, and do not enter
  `ReadSession` read results. Child tool lifecycle mirrors remain available to compatibility consumers and diagnostics, but parent V4
  ProductProjection does not materialize ordinary child tool mirrors into `ToolCallRow`; dedicated
  `RespondToCoordinator` cards display only in child session conversations, while parent sessions continue showing only
  Agent/Task summaries.
- Child final assistant text still represents task final results; `RespondToCoordinator` does not end tasks.

## Persistence And Visibility

- When response commands are drained by parent runtimes, complete `<subagent-message>` carriers are written to parent
  model history and session stores, containing schema-validated, XML-escaped `summary` and `message` without additional semantic truncation. This way active/idle delivery, session hydrate, and parent resume use the same model
  context; enqueue success itself still does not mean persisted.
- The synthetic user message source `subagent_message` here and
  `SessionEventType.SubagentMessage` lifecycle/progress events are two structures. The latter is only for progress summaries; the former is
  complete model input for coordinator responses and must not be truncated into summaries based on historical progress-event constraints.
- `model-only` is a display and context projection boundary, not a "do not persist" marker. User-visible message projections, session
  titles, and `ReadSession` must filter this carrier; exports, diagnostics,
  privacy reviews, and storage budgets reading raw parent session stores must handle potentially complete replies.
- Before compact, this carrier can enter parent provider history; after compact, model-only original messages are not required to be
  retained as-is in compact tails, but their semantics may enter compact summaries. UI hiding must not be interpreted as data deletion.
- Child ordinary tool/model/turn transcripts remain only in child sessions; this channel persists only single replies explicitly sent by children through
  `RespondToCoordinator`, without copying full child transcripts.

## Scheduling

`RespondToCoordinator` uses `concurrentSafe: true`. It can enter the same parallel groups as `Read`, `Glob`, `Grep`, and other
concurrent-safe tools; `Bash`, `Write`, `Edit` continue following existing scheduler
safety rules. Models should prioritize issuing reply calls and continue issuing next work tool calls in the same assistant step.

Child currently executing tool batches are not interrupted by coordinator input; steer drain appends `Message from coordinator:` input after batches
end and before next child provider requests. If coordinator
input arrives when the child's current model step closes normally text-only, first persist that assistant, then append coordinator input with
`user` role and continue issuing next provider requests along the same active turn; only
terminal states unable to continue current turns such as stop/cancel/interrupted, or existing FIFO barriers preventing safe inline
execution, fall back to ordinary future queues.

## Permission

- The tool retains `readOnly: false`, `destructive: false`, `sideEffectScope: "session"`.
- Plan mode allows this non-destructive, approval-exempt session-local
  control action through explicit `allowedInPlanMode` capability.
- Global disallow, project deny, and project ask continue taking effect before Plan-mode capability.
- Session mutations must not be disguised as read-only.

## Result Semantics

- Success results use queued copy and remind children to continue current tasks unless coordinators explicitly modify or end goals.
- Synchronous enqueue failures return failed results; failure copy likewise reminds children to continue current tasks.
- When coordinator ports are missing, the tool does not register; abnormal forced calls return configuration errors.
- Response commands and subsequent Agent completion notifications both use `priority: "next"`.
  Both can appear in the same provider request or adjacent requests, but responses' first provider-visible
  positions must precede completion notifications.

## Failure Semantics

- Command enqueue is the sole synchronous acknowledgement boundary.
- Child dedicated cards' summary bodies show only input `summary` and failure status, without copying `message`, `responseId`,
  `error`, or raw results; real tool execution failure reasons show only through `ToolLayout` generic failure status
  tooltips on hover/copy, while business `status: "failed"` does not fabricate error details or expansion areas.
- Parent persistence, provider request, or process failures after enqueue do not retroactively modify completed child
  tool results.
- Active-loop snapshots are one-time best-effort turn boundaries, not provider request delivery barriers; `subagent-message`s arriving after snapshots
  are not guaranteed to enter current requests and may be consumed by subsequent active requests or outer queues.
- P0 provides no durable retry, inbox/outbox, read receipts, or process restart recovery.
- While single long-running tools have not returned, child models have no control and cannot immediately call reply tools.

## Out Of Scope

- Complete Agent Teams, teammate mailboxes, team rosters, or sibling routing.
- Complete child-side `SendMessage`.
- `replyTo`, message read receipts, or durable mailboxes.
- Interrupting single executing tools.
- Modifying schedulers to force unsafe tools parallel with reply tools.
- Restoring or adding ordinary child tool rows inside parent Agent cards.
- Adding app-to-agent RPC, or modifying desktop/mobile runtime ownership, workspace identity, remote
  session routing, and client command queues.

## Verification

- Contracts: strict input/output schemas, 20,000-character limits, and routing field rejection.
- Core: child-only tool surfaces, Plan-mode permission, active/idle/terminal-race command intake,
  max model concurrency 1, FIFO ordering, enqueue failure continuation, and hydrate parity.
- Shared: protocol sources, model-only visibility, source-only fallback, and title filtering.
- Session context: `subagent_message` does not enter local relevant snippets.
- E2E `BG25`: `SendMessage -> RespondToCoordinator + continued work -> parent model-only wake ->
child completion`, simultaneously verifying child conversation observability, parent sessions not materializing ordinary child tool rows,
  and no top-level synthetic user bubbles.
- E2E `O19`: under real schema validation errors, covered child card bodies showing only input `summary`
  and "reply failed", without showing provider wrappers or raw error bodies, with cards non-expandable. WDIO assertions for generic tooltips showing corresponding `context.errorText` after hovering failure status are not yet completed, with current coverage status remaining
  `partial`.
