# Permission Approval and Project-Level Allow

## Background

The desktop permission dialog needs to support "Always allow in this project". The agent already supports `permissionUpdates` internally, but the app side only receives a simple allow/deny response, so the UI can only show "Allow only this time" and "Deny".

## Goals

Model permission options as a combination of "display copy + real protocol response":

- `allow_once`: Allow only this tool call.
- `allow_project`: Allow subsequent matching tool/rule calls in this project, with `permissionUpdates` carried in the response.
- `deny`: Deny this tool call.

Trusted official CUA also has a restricted project-level capability-group semantics: after the user first chooses
`allow_project` for official CUA, subsequent official CUA tools in the same project share that one grant and no longer
prompt one by one because tool names such as `get_app_state`, `left_click`, `key`, and `drag` differ. This exception only expands
the matching scope within the official CUA tool family; it does not change the one-time semantics of `allow_once`, nor does it expand permissions for ordinary MCP
tools.

## Protocol Constraints

`interaction/requestPermission`, the `permission.requested` event, and the pending permission snapshot must all carry `options`. Each option must contain:

- `optionId`: Stable option ID.
- `kind`: UI display semantics.
- `name` / `description`: Display copy.
- `response`: The `PixCodePermissionResponse` returned unchanged to the agent when the user selects that option.

The legacy app passes the decision through according to option.response; V4 hands it to the interaction handling already registered by the Agent via the stable optionId and does not derive the response from the UI index. Full access is the separate submission action described below and cannot be treated as an ordinary allow.

## Deny with feedback (V4)

A V4 permission snapshot can declare "feedback may accompany a denial" through `freeText: true`. That field is an input capability, not
a fourth permission decision, and it does not change the `allow_once`, `allow_project`, and `deny` protocol.

- Desktop, Web, and mobile `/remote` reuse the same `PermissionDialog` and `resolveInteraction`; desktop keeps
  `desktop-continuous`, and Web/mobile keep `web-remote-replayable`.
- Feedback submitted by the user is sent with `resolveInteraction.answer.freeText` and, together with `optionId: "deny"`, enters the same
  provider-visible denied `tool_result`; no new real user message, `steer`, or permission event type is added.
- The denial content starts with the stable Deny copy; non-empty feedback is appended in a fixed format: the stable copy followed by a space,
  `To tell you how to proceed, the user said:`, then a newline placing `<trimmed feedback>`.
- Blank feedback falls back to the stable Deny copy; `freeText` carried by an allow option is ignored; an unknown option still fails closed as deny.
- The input box is a separate UI navigation row whose number follows the permission options (it is `5.` when full access is supported, and still `4.` for the old capability combination), selected and highlighted separately from Deny; by default the first permission option still has focus. Up/down keys and Tab / Shift+Tab cycle between the permission options and the input row, and the corresponding number key (`5` for the complete options) focuses the input row without submitting; IME candidate selection does not switch rows.
- The input row and permission options belong to the same visual group, with row spacing uniformly 4px; spacing between tool details, the option group, and the bottom confirmation area remains 12px. The input box stays outside the permission `listbox` and does not change the accessibility semantics of the permission options.
- When the input row is non-empty, Enter or confirm submits Deny with feedback; when blank, Enter does not submit and confirm is disabled. An ordinary Deny confirmation still carries existing non-empty feedback, Allow still ignores feedback; Escape still only exits input focus, and the five-row limit is unchanged.
- The PermissionDialog feedback input is a multiline text box that wraps automatically and grows with content; the number aligns with the vertical center of the first line of text in the textarea and does not move with the overall height of the input box (ordinary permission options remain centered), up to 5 rows and 4096 characters, scrolling inside the input box after the row limit is exceeded; the shared `resolveInteraction` schema does not restrict `freeText` for other
  interactions, avoiding narrowing the existing behavior of AskUserQuestion, Plan, and generic user-input. Unsubmitted drafts exist only in
  renderer memory, and pending commands continue to store only sensitive summaries.
- Legacy v3, TUI, and bot do not declare this capability and continue to use the ordinary Deny compatibility path.

```text
UI focus (fullAccess): [1 Allow once] <-> [2 Allow project] <-> [3 Full access]
       ^                                                          |
       +---------------- [5 Feedback] <-> [4 Deny] <---------------+
                               |
                                                        Enter / Confirm
                                                               v
                                            existing Deny + answer.freeText
```

## Dialog Display Semantics

- `reason` continues to be retained with the permission request for policy diagnostics, logs, and recovery paths; the UI should not treat every policy reason as a user prompt.
- `High risk tools require explicit approval` and `Tool has side effects and requires approval` are internal policy explanations and are not shown in the permission dialog. The dialog already expresses the approval state through "Waiting for confirmation", tool details, and action options; repeating these explanations does not help the user decide.
- The specific `description`, commands, file changes, URLs, and other actionable details in tool input are still shown under the existing rules.

## Rule Generation

The `permissionUpdates` for `allow_project` uses `addRules`:

- `behavior: "allow"`
- `toolName` comes from the permission request.
- For non-Bash tools, `ruleContent` continues to extract a URL, path, or glob from the permission input as much as possible; when nothing can be extracted, only the tool name is recorded.
- For Bash tools, the CLI's AST-aware rule policy generates a stable command prefix or exact rule; the app, host, main, relay, and TUI must not re-derive it from input.
- Only a CUA tool entry verified through the official plugin authority secret gate carries the runtime
  `permissionCapabilityGroup: "official_cua"`. Its suggested `allow_project` rule uses the reserved key
  `pixcode:permission-capability:official_cua` in the existing `{toolName, ruleContent?}` structure, adding no wire field and deriving nothing from a forgeable MCP
  server/tool name.
- A capability-group reserved rule carries no `ruleContent`. It expresses the user's authorization for the whole group of official Computer Use
  capabilities in that project, not string matching against a particular coordinate, path, or app input.

A Bash stable prefix uses the existing `"<prefix>:*"` encoding; when it cannot be normalized safely, contains a redirect/dynamic
structure, or is a high-risk broad action, the full command exact is saved. A compound command returns at most five independent rules;
exceeding the limit falls back to the whole-string exact. Read-only invocations are automatically allowed by the Bash readonly policy and write no redundant rule.

`suggestedPermissionUpdates` must enter the `permission.requested` durable event and the pending
snapshot. Desktop continuous, mobile replayable, refresh recovery, and TUI uniformly display and return this authoritative data;
they cannot separately compute different authorization scopes.

## Official CUA Capability-Group Boundary

Capability-group matching depends on both the "persisted rule" and the "trusted authority of the current tool entry":

```text
official plugin config + authority secret
              |
              v
register MCP tool -- verified? -- no --> ordinary exact-tool permission
              |
             yes
              v
tool entry carries permissionCapabilityGroup=official_cua
              |
     first allow_project
              v
project ruleset stores official_cua group rule
              |
   later tool in same project
              v
stored group == current trusted tool group ?
        | yes                         | no
        v                             v
      allow                      normal ask/deny policy
```

Combinations that must be accepted:

- Under the same `projectId` and the same verified official CUA authority, after the first
  `allow_project`, other official CUA tools hit the capability-group rule.
- Old exact-tool, Bash prefix/wildcard, and tool-only rules keep their original semantics.
- When a permission request is recovered from desktop continuous to mobile `web-remote-replayable`, the same
  option response is still replayed; the project rule is persisted only once by the Agent's session store.

Combinations that must be rejected or returned to normal prompting:

- The next call after `allow_once`.
- A different `projectId`, a missing persisted session, or project identity drift.
- A third-party MCP using the same server/tool name, forging an official plugin id, overwriting with a same-named tool, or
  authority verification results drifting.
- Non-official CUA tools such as ordinary MCP, node_repl, and browser-use.
- Manually writing the reserved key while the current tool entry has no trusted official CUA capability; it must return to normal
  ask/deny and cannot fall back to an ordinary exact toolName.

The capability group must not be encoded as `mcp__computer-use__*`, a server-name wildcard, or a plugin-name wildcard.
Those strings can all be imitated by third-party MCPs and cannot serve as authorization authority.

## Storage Compatibility

Project permissions continue to be stored in the `permission/ruleset` JSON in `local_setting`, adding no SQL migration,
not changing the schema version, and not changing the strict `{toolName, ruleContent?}` shape of `PermissionRuleValue`; old exact, `:*`, wildcard, and tool-only rules are preserved unchanged.
The capability group uses a reserved `toolName` key that the old schema can parse and that an old Agent will only safely ignore; among these, Bash
prefix/wildcard is instead matched safely by the AST evaluator per invocation, avoiding old broad rules swallowing appended commands in a compound. When no new authorization occurs, historical rulesets must not be batch-rewritten.

This encoding is a mixed-version and rollback boundary: the strict schemas of old desktop/mobile/bot can display and return
that rule unchanged; a new Agent interprets it together with the capability of the current trusted tool entry. If rolled back to an old Agent,
the reserved key will not match a real tool; at worst it will prompt again, and will not expand authorization or make a pending permission
unparseable.

This covers common permission requests such as shell commands, file paths, and network URLs, while preserving the agent side's right to interpret rules.

## Acceptance

- A permission dialog that does not support the full-access capability retains three items: allow only this time, always allow in this project, and deny; when supported, it uses the four items below plus the optional fifth feedback row.
- After clicking "Always allow in this project", the response returned by the app contains `permissionUpdates`.
- Subsequent matching rules no longer repeatedly prompt for permission.
- The project-level option for official CUA explicitly shows the "Computer Use" scope; after it is selected, in the same project
  `get_app_state → left_click → key → drag` shows only the first confirmation.
- Same-named third-party MCPs, different projects, and authority drift cannot reuse the official CUA capability-group rule.
- The permission dialog read-only displays the prefix/exact scopes to be added and provides no editable pattern input; a multiline or overlong
  exact shows only a bounded first-line summary, and the full rule is passed through only with the response and does not enter the option DOM.
- After refresh/replay, the scope copy and the original `permissionUpdates` match the first request.

## Approval Dialog "Allow, and Switch To..." (Todo158)

When the Agent supports the complete submission capability, an ordinary main-task approval provides in order: allow once, always allow this command, allow and switch mode, and deny; when `freeText` is declared, feedback is the fifth row. Project allow for a command retains the prefix/exact rule given by the Agent; files, network, MCP, and CUA retain their own scope copy.

The description for item 2 of a command approval is "Within the project scope, subsequent identical commands will not prompt again"; item 3 is "Allow, and switch to [mode]". When entered from pre-change confirmation, it defaults to autonomous mode (guarded), and the menu can be expanded separately to choose full access (yolo). Menu selection does not release the tool; only submitting that row authorizes it, and full access still requires a secondary risk confirmation. When the current execution permission is already autonomous mode, only the action to switch to full access is provided and no menu is shown. When an old Agent has not declared the new capability, the original full-access entry is retained and no new-session inheritance is promised. Icons and colors are shared with the input box.

Item 3 uses the same row layout as the other options: one column for the number, and on the right, in order, the action copy, the mode menu, and the explanation "New sessions in the same project will also use the selected mode"; the explanation uses the same font size as other option explanations, and when width is insufficient it wraps to the next line left-aligned with the action copy. The whole row has only one selected/hover background layer, and clicking any non-menu position in the row is equivalent to submitting that row; the mode menu can be opened separately without submitting.

Only the approval dialog's mode authorization action batch-switches the current task Runtime, that task's Composer, and all accepted queue items not yet executed (including held/Guide) to the `guarded` or `yolo` submitted by the user. Each `planEnabled` is retained separately; other configuration, body text, attachments, order, and delivery method are unchanged; existing Plan tool restrictions still take effect. The ordinary Composer menu still only changes the draft. The current turn continues executing, creates no new message, and does not modify the Agent project permission/mode or ruleset. After the initiating side receives the receipt that the command actually completed the selected mode authorization, it updates only the current project Composer Recent permission; a blank session newly created on the same side, same Host, and same project immediately inherits it without needing to send another message. Cancellation, denial, late responses, and cases where an old Agent has no authorization proof do not write. Model, Plan, existing sessions, and other projects retain their original behavior; later accepted explicit submissions can still update the preference.

```text
resolveInteraction(allowAndSwitchGuarded / fullAccess) → session FIFO → registry + broker claim (Hook loses the race)
 → queue consumption barrier, fixed target IDs → SQLite atomic execution / session_input / receipt
 → Runtime memory → SessionModeChanged (mode + permissionGrant + target IDs)
 → V4 config/queue projected together → Composer consumes once by interactionId
 → current broker allow → current tool continues
```

- Project ownership queries serve only new-session preferences. The response is registered and sent first; the project query runs in parallel with sending, and the Agent can release the tool without waiting for the query. Direct ACK and reconnect query share the settlement entry point; Recent is written only after both ownership and the actual authorization receipt are determined. When the query fails, or ownership is not obtained before refresh, the project is not guessed.
- When the same request has already submitted a permission but has not finished publishing, choosing another permission does not re-authorize. The Agent returns a reason code indicating the original mode; the UI fixes that request's retry target and prompts the user to click the original mode to retry, without auto-submitting. Visible approval actions and mode controls are translated separately, and accessible names use complete localized sentences.
- The new optional `modeSwitch`: an ordinary main task is `choose`, and a dangerous command in autonomous mode is `fullAccessOnly`. The latter does not deliver the old `fullAccessOption`, so old clients still have only the ordinary one-time option; an ordinary main task retains the old entry for compatibility. Switching must use an independent optionId and an actual authorization receipt and cannot be handled as an ordinary allow.
- AskUserQuestion, ExitPlanMode, workflows requiring independent confirmation, and child-origin approvals do not declare this capability; a child continues with the original approval and cannot claim the child task has obtained full access merely by switching the parent Runtime where it is displayed.
- The Agent registry validates session/interaction. Cancellation before the transaction starts, a Hook that has already won, an already-denied or late response does not elevate privileges; duplicate submissions of the same request share one operation. Failure after claim retains the approval and supports explicit retry or denial.
- The SQLite transaction simultaneously saves the current execution state, the target queue's permissions, and a receipt deduplicated by interactionId, adding no table. Transaction failure rolls back everything; a retry after commit uses the original fixed targets and does not include later submissions.
- Guide consumption and reserve/promote coordinate with the authorization barrier; consumption/promotion operations already in progress finish first, and the approval can be retried. When event publishing fails, subsequent mode changes/queue consumption first recover the committed event; projection-failure retries rebuild from the original authoritative log, preserving the order of later events. The tool is released only after projection commit completes.
- Each full-access attempt manages waiting independently: after submission/projection failure, that attempt's barrier is released, and legacy responses or timeouts that have already arrived or arrive later continue to close out under the original semantics; when there is no response, the approval is retained for explicit retry/denial. A retry must establish a new barrier and cannot reuse an already-realized failure notification to release early.
- Cold recovery uses only a receipt that is valid and belongs to the current session as the Composer authorization marker; invalid records or unknown extension fields are logged as diagnostics and skipped, old in-memory markers are cleared, and task recovery continues. Idempotent retries of an authorization action still strictly reject a damaged receipt and do not re-authorize according to the current queue.
- The Composer persists the processed grant ID within the existing workspaceIdentity/session draft; ordinary snapshots and queue edits cannot trigger the old authorization again. Queue editing changes to in-place freezing ([Composer edit mode](ui/composer-edit-mode.md)): when entering edit mode, the queue item's recorded mode, Plan, model, and reasoning are loaded into the toolbar (fields missing from old items retain the current draft), after the user modifies them they are written back in place by `editQueueItem`, and when exiting edit mode the original draft configuration is restored. Scope switching does not modify other tasks; new submissions are handled according to their own explicit configuration.
- Desktop continuous and mobile replayable follow their respective delivery/reconnect contracts; process restart recovers execution state and grant markers, and the queue still follows the existing cold-recovery discard rules.

Implementation and acceptance evidence is in [Todo158](working-memory/provider-refactor/steps/todo-158-permission-dialog-full-access-and-queued-mode.md) and the [coverage matrix](testing/conversation-session-e2e-coverage-matrix.md). A pending E2E is not automatically treated as manual admission or as the full mobile chain passing.

## Command Preview Completeness (2026-09-28)

- A Bash command in a permission card wraps automatically by default and shows at most three lines; "Expand command" is shown according to actual rendered overflow.
- After expansion, the full command is retained, occupies at most ten lines of height, and the end is viewed through vertical scrolling; collapsing and keyboard operation are supported, and a long path on a narrow screen must not widen the page.
- While waiting for authorization, only input is shown, with no output or "No output" placeholder. The empty-output prompt after actual execution completes retains its original behavior.
- Expansion state belongs only to the command preview component; it does not change the permission response, execution state, desktop continuous, or mobile replayable chain.
- Browser regression covers desktop/mobile widths, light and dark themes, long-command expand/collapse, end reachability, no expand button for short commands, and authorization buttons remaining usable.

Verification record: `permission-full-access.test.mjs` shared UI browser E2E, 8 items passed (390/1200 widths, light and dark themes); related unit tests 14 items, `pnpm typecheck`, `pnpm lint` (0 errors), and architecture gates passed. This run did not execute the full Electron chain or mobile relay integration tests; the browser fixture still retains pending manual-admission status.

The expand control uses secondary text and text-ui-sm font size; the Chinese label is "Expand command / Collapse" and the English label is "Show full command / Collapse", with a directional arrow shown on the right. It uses a link button, removes horizontal padding and border, stays transparent at all times, and gives underline feedback on hover / focus-visible; the button text is strictly left-aligned with the command body, and the default button height is retained as the touch area.

The command scroll viewport extends to 4px from the right inner edge of the card, and the body keeps its original indentation and usable width through padding inside the viewport; the collapse button sits outside the scroll viewport and does not scroll with the command.

The `$` start marker and the command body are placed in the same scroll viewport; after scrolling away from the first line they disappear together, and they reappear on returning to the top; it must not be fixed beside the middle of the command.

Keyboard path: when a long-command expand button exists, the default first permission option returns to the command button with Shift+Tab, and the button returns to the first item with Tab; after expansion, continuing Shift+Tab can enter the command scroll viewport. Expanding/scrolling must not submit authorization. When a short command has no button, the existing option cycle remains unchanged.

## Group task scope

Feishu/Lark group tasks use `SessionInfo.permission.scope = "session"` before tool execution. The first trusted group input initializes an empty session ruleset; later inputs retain only that task's explicit approvals. Session-scoped tasks do not read or write project approval memory. Existing private/Desktop tasks without this marker retain project semantics. An explicit owner mode change remains session configuration; message text and model output never set the marker or grant permissions.

```
trusted group input → persisted session scope → tool permission check
                                             → session grants only
owner approval      → same pending request   → session grant update
```
