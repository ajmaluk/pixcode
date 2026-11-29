# Plan Mode Approval Boundary

## Background

Plan mode's `ExitPlanMode` is the plan review boundary: after the model submits a plan, it must wait for explicit user approval before exiting `plan` and continuing implementation.

## Semantics

- `EnterPlanMode` can enter read-only plan state without confirmation.
- `ExitPlanMode` in `plan` mode always requires user confirmation, including scenarios entering plan from `yolo`.
- Only after the user approves `ExitPlanMode` does the runtime restore the mode from before entering plan and allow subsequent editing.
- When the user rejects `ExitPlanMode` without filling in revision feedback, the current turn must end, the session remains in `plan` mode, and waits for the user to continue entering revision feedback.
- When the user fills in revision feedback in `ExitPlanMode` approval, the runtime remains in `plan` mode and persists the feedback as a real, ordinary `user` message; the `ExitPlanMode` tool result returns only a bridging note telling the model user feedback will follow in the next user message. This way UI / resume / provider-visible history all treat this feedback as a new user query, rather than swallowing it into tool results or displaying it as a turn steer guidance message.

## Tool Permissions: Plan Gate Plus Original Mode

Plan only tightens on top of the pre-entry mode (hereafter original mode), without adding new allowances. Determination order:

```text
Plan switch tools (EnterPlanMode / ExitPlanMode)   (their respective existing rules)
  -> tools requiring user interaction (AskUserQuestion etc.)    -> ask
  -> guarded dangerous command single confirmation (when Plan is off)
  -> alwaysAsk tools                              -> ask; in-session authorization and workflow revisions initiated by this session allowed
  -> disallowedTools / project deny / project ask       (order unchanged, takes precedence over Plan)
  -> ReplyToChannel pre-approval                         (matches only original session replies)
  -> Plan gate
      read-only, non-destructive, approval-exempt              -> allow (original mode also allows)
      session control tools declaring allowedInPlanMode     -> allow (unchanged)
      read-only but approval-required (WebFetch, readOnlyHint MCP) -> do not block, hand to original mode
      non-read-only, non-destructive MCP
          original mode yolo / guarded                 -> do not block, hand to original mode
          other original modes                            -> ask, single confirmation
      other non-read-only tools, destructive MCP           -> deny mode.plan.nonReadOnly
  -> guarded dangerous command single confirmation                  (when gate did not deny and dangerous command rules hit, same as standalone guarded)
  -> original mode determination (yolo/guarded allow; build/edit follow allow rules, pre-approved URLs, mode default policies)
```

- With Plan on, guarded dangerous command single confirmation is ordered after the Plan gate: approval cannot lift Plan denials, and tools passed by the gate that hit dangerous command rules still require single confirmation. Current dangerous command rules match only Bash write commands, which are denied by the gate first.
- Branches ordered before the Plan gate are unconstrained by Plan: alwaysAsk tools' in-session authorization, and project ask rule prompts
  (execute after consent or PreToolUse Hook allowance). Therefore under guarded + Plan, dangerous commands hitting project ask rules
  use ordinary prompts rather than single confirmation. These two places are existing order, unchanged in this round.
- Old sessions' `mode=plan` without recorded original mode determine original mode as build.
- MCP identity is recognized by tool permission declaration `permission.permission === "mcp"`, not inferred from `mcp__` name prefixes.
- `readOnlyHint` is self-reported by MCP servers, used only to let tools pass the Plan gate, not to directly allow;
  under build/edit, MCP default policies still prompt unless allow rules hit.
- Non-read-only MCP prompts under Plan are ordered before allow rules: project allow rules and `allowedTools`
  cannot skip them. Prompts offer only single allow and deny, not "always allow" or "full access":
  rules remembered under Plan would not take effect, and offering these options would make users think they had authorized.
  PreToolUse and PermissionRequest Hooks can still answer this prompt per existing rules.
- MCPs with explicit `destructiveHint: true` and other non-read-only tools are denied under Plan, even when original mode is yolo.
- Both `Agent` and `SendMessage` declare as read-only and pass the Plan gate per the table above (project deny / ask rules still take effect before the gate):
  subagent tools are determined by child sessions' own permission modes.
  Newly opening and resuming ended subagents use the same rules, computing child session modes from parent sessions' current state (see CLI `07-subagent.md`
  "Child Session Permission Modes"); when profiles do not declare `permissionMode`, if the parent session is in Plan, the child session is also in Plan;
  sending messages to running subagents only delivers messages, without changing their startup modes.
- MCP tool registration, model-visible schemas, output budgets, timeout, cancellation, logging, and UI permission display protocols are unchanged.

### SendMessage Fix Reason (2026-11-09)

`SendMessage` originally declared as non-read-only and was denied under Plan by `mode.plan.nonReadOnly`, while `Agent` declared as read-only and could pass.
When subagents ended with empty reports, parent sessions under Plan could not wake them to resend reports and could only open new subagents to redo work (ZCT-2119028473032097792).
For ended subagents, resume and new-open use the same rules to compute child session modes; this path is no broader than `Agent`. For running subagents, Plan
became broader: parent sessions can send them new instructions under Plan, while they still execute per startup modes (e.g., yolo at startup means approval-exempt execution).
This is an accepted behavior change.

### Fix Reason (2026-10-31)

The original implementation replaced original modes under Plan with an independent determination: read-only tools and non-destructive MCPs were directly allowed, ignoring
`needsApproval`. Therefore Plan was actually broader than build: arbitrary-URL WebFetch, MCP write tools without declared annotations, and host `node_repl`'s `js` (which can execute local Node code) require approval under build but
executed directly under Plan. `EnterPlanMode` needs no confirmation, so after prompt injection models could first enter Plan then call these tools.
Now the Plan gate only blocks, with allowances coming only from original modes; non-read-only tools and destructive MCPs are still directly denied.

## Interaction Implementation

`ExitPlanMode` remains a model-called tool, and the runtime still creates approval boundaries through the permission broker. To let users directly enter revision feedback in approval dialogs, `ExitPlanMode`'s broker implementation reuses `AskUserQuestion`'s `interaction/requestUserInput` channel, rather than showing ordinary `interaction/requestPermission`.

- `approve` maps to permission `allow`.
- Closing the dialog maps to permission `deny` without feedback, retaining the old behavior of stopping the current turn.
- Custom input maps to permission `deny + reason` with `reasonSource: "plan_approval_feedback"`, expressing "plan needs revision"; the runtime may rely only on this explicit source to interpret as "user requested plan revision", and must not treat other `deny + reason` from hooks, project rules, or brokers as feedback.
- After the runtime receives `reasonSource: "plan_approval_feedback"`, it first injects a tool result for `ExitPlanMode` to close the provider's tool-use protocol, then writes custom input into real user message history through the active-turn pending input path with `source: "plan_approval_feedback"`. This order ensures provider-visible history is `assistant tool_use` -> `tool_result` -> `user feedback`, while reusing `persistUserPrompt` so next resume can see this feedback. The UI renders default-source active-turn steers as guided/steer messages; plan approval feedback must render as ordinary user bubbles.
- Ordinary `AskUserQuestion` does not apply this rule: its answers remain tool call results; only `ExitPlanMode` approval feedback upgrades to new user messages.
- The projection layer maps `ExitPlanMode` pending permissions to pending elicitations and filters corresponding `permission.requested` live events, avoiding the UI showing both ordinary permission dialogs and input-capable dialogs simultaneously.

## Fix Reason

Previously, rejecting `ExitPlanMode` was wrapped as ordinary tool failure and continued feeding the model. After receiving failure results, models might rethink within the same turn and resubmit another plan version, showing users new confirmation dialogs before they entered revision feedback. Now feedback-free `ExitPlanMode` rejection results carry turn control; the runtime stops the current round immediately after committing rejection records, avoiding self-loops in the plan review stage.

Rejections with feedback cannot stop the current round, but also must not hide user wording in tool results. The reason is this content comes from active user input, semantically equivalent to the next query; if written only to tool results, the UI shows no user bubble, and session resume cannot restore review traces as real user messages. Therefore this path must reuse the real user message persistence chain.
