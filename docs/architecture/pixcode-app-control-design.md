# PixCode Session Tool Design: Standalone CLI and App

Status: the 2026-10-23 version has been implemented; for the verification scope see the [coverage matrix SCT section](../testing/conversation-session-e2e-coverage-matrix.md). Source baseline: `staging@a06fccd0db`. Section 0 is the 2026-11-02 revision; its verification scope is likewise in the coverage matrix.

The user has approved implementing this design: two runtime positions, the standalone CLI and the App, an independent core package, port injection, and independent unit tests; external MCP is out of scope for this phase. The contracts below correspond to this phase's implementation; concrete runtime evidence and unverified scope have been recorded in the coverage matrix, and implementation completion is not equated with release. The background CLI first adopts this document's initiating-runtime hosting and exit close-out strategy; when a cross-process target's owner cannot be confirmed, writes are refused, and silently starting another copy of the same history is forbidden.

## 0. Unified Tool Names and Session ID Parameters (2026-11-02 Revision)

User approval: the model sees only one set of tool names, and the App is a superset of the standalone CLI. The old `cli_*` / `app_*` prefixes are removed, with no aliases retained. The ports, owners, and guards described in sections 1–8 below are unchanged and now use the new tool names.

```text
8 shared (registered in both runtime positions, with the same names and intent)
  ListSessions  ReadSession  CreateSession  ForkSession
  SendToSession  WaitSessions  InterruptSession  RenameSession
4 App-only (registered only in App-hosted Agents)
  ListProjects  OpenSession  SetSessionArchived  SetSessionPinned

Agent in the standalone CLI ─▶ the shared 8 ─▶ CliSessionControl (local CLI session store + this process's owner)
App-hosted Agent    ─▶ the shared 8 + the App 4 ─▶ AppSessionControl (Host reverse RPC)
```

- The runtime position is still determined by trusted startup assembly; the model cannot switch it. The same tool name is fulfilled by different implementations in the two places, with identical result structures.
- Input schemas are registered by runtime position: the shared tools' common parameters are consistent; parameters meaningful only in the App appear only in the App schema, for example `CreateSession.project` and `ListSessions.project/workspace/archived`. The standalone CLI `CreateSession` uses `cwd`. The model sees only the schema registered for the current runtime position.
- Tool declarations (descriptions, permission names, budgets, timeouts) are maintained in a single copy and shared by name; permission rule names change from `session_control.<cli|app>.<method>` to `session_control.<method>`.

### 0.1 Session ID Parameters

All parameters pointing to an existing session gain, in addition to the original full reference, a form that supplies only the session ID; exactly one of the two must be provided:

| Location                                                                   | Original form                        | New form                           |
| -------------------------------------------------------------------------- | ------------------------------------ | ---------------------------------- |
| read / fork / send / interrupt / rename / open / set_archived / set_pinned | `session: SessionRef`                | `sessionId: string`                |
| Each WaitSessions operation                                                | `{ session: SessionRef, commandId }` | `{ sessionId: string, commandId }` |

- Resolution happens on the trusted side; the result is equivalent to passing the full reference, and execution then follows the existing authorization, owner, and guard paths, adding no new permission path.
- App: look up by the unique index `(host_id, task_id)` in the Host bound to the caller, checking only this Host's product sessions; if not found, return `forbidden`, consistent with when the original full reference does not exist on this Host. Sessions from other sources still cannot be operated on, and there is no cross-source search by ID.
- Standalone CLI: look up by ID in the local CLI session store and complete the workspace; write operations still require this process to host that root session (see 0.2).
- When both forms are provided, both are missing, or the ID is invalid, return `invalid_input`; a full reference appearing together with an ID is treated as an input error, with no consistency inference.
- list / read results continue to return the full reference plus workspace, project, and source, for display and subsequent calls; the model can later use only the `sessionId` from them.
- The `#sess_*` / `#session_*` reference reminder now points to the `ReadSession` `sessionId` form (changed together with the ReadSessionContext removal).

### 0.2 Standalone CLI: Reads Do Not Require an Owner

Reads and writes use different boundaries: reads need only the local user's access to the CLI session store, while writes still need a unique owner.

| Tool              | After the revision                                                                                                                                                                                                |
| ----------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `ListSessions`    | Reads the local CLI session store; by default lists only root sessions (`parent_id is null`), optionally narrowed to one directory with `workspace`, filtered by title substring, paginated by most recent update |
| `ReadSession`     | Any session ID can be read, including child sessions and historical sessions; does not resume, start a runtime, or claim                                                                                          |
| Other write tools | Unchanged: take effect only on root sessions hosted by this process's manager with verified source; unknown owners are explicitly refused                                                                         |

- list / read read only the persistence layer, with summary status from persisted facts; roots hosted by this process additionally carry live status and executionId, while other sessions have status `unknown` and availableActions containing only `readSession`.
- Reading bodies: paginate by time from the earliest message, return only the active branch, and, by the same criterion as the product conversation UI (`getConversationMessageProjectionPolicy`), retain only real user input, visible replies, and timeline events. Runtime reminders, environment information, and interrupt markers, although persisted as user messages, are not returned.
- No new index tables or caches; the CLI session store is held by the CLI itself, and when the App and standalone CLI share the same store by default, the standalone CLI can also read App session bodies, which matches "reads can read anything".

### 0.3 Unchanged Parts

- The ports, owners, reverse RPC, Host authorization, fences, deduplication, and wait observation chains of the two runtime positions are unchanged.
- Subagents, workflow child sessions, and auxiliary sessions still do not register these tools.
- For the two defect fixes for retries and long-turn waits, see 0.6 and 0.7; for the ReadSessionContext removal, see 0.8.

### 0.4 Read-Filtering Defect Fix (Implemented with This Revision)

Symptom: the App's `ReadSession` returns runtime reminders, environment information, and interrupt markers as `role=user`; in desktop E2E a page of body text therefore exceeded 32 KiB and was converted into a file reference. Cause: the Host reads bodies through the CLI's `session/messages` forward pagination, which performs only active-branch projection with no visibility filtering; since staging, such hidden reminders are all persisted.

Fix: filtering lives in the CLI unique owner's forward pagination, filtering before paginating so that both `limit` and cursor land only on visible messages; default and backward reads keep their original behavior and do not affect other consumers. The forward cursor must hit a visible message; when it cannot be found (for example, a rewind happened between pages), return an error rather than re-reading duplicate pages from the start. Standalone CLI reads use the same criterion (the `active-transcript` module).

### 0.5 Standalone TUI: Background-Session Approvals Route to the Current TUI

Symptom: for background roots created by `CreateSession` / `ForkSession` in the standalone TUI, tools needing approval are immediately denied and the user never sees the prompt. Turns in the main session started without a user submission have the same defect: background-task notifications arriving while idle are drained by the Core itself to open a turn (`enqueueRuntimeCommand` in `runtime-command-queue.ts`) without going through `submitPrompt`, so prompts likewise land on an empty callback. This point has only code-path evidence; the SCT08 runtime case covers only background roots.

There are two causes:

1. No interaction port was passed when assembling the background root, so the Core fell back to the denying broker.
2. The TUI's approval callback is valid only within a single `submitPrompt` / `sendInput` call and reverts to empty when the call ends. Only after the initiator's turn ends might the background session start asking, at which point there is no callback.

The fixed chain:

```text
User submission ─▶ Session A (initiator, may be yolo)
              │ CreateSession / ForkSession
              ▼
          Session B (background root, fixed build; A's yolo does not pass to B)
              │ tool needs approval
              ▼
          the same permissionBroker passed in by the launcher
              │
              ├─ Standalone TUI ─▶ approval entry registered during TUI mount ─▶ approval queue (FIFO, only the head is shown)
              │                                             │ above the panel: from background session <sessionId>
              │                                             ▼
              │                                         user choice ─▶ answers only this one request from B
              │
              └─ headless (-p) ─▶ deny immediately ─▶ B's tool receives the denial result
```

Sequence (A's turn may have long ended):

```text
User        TUI approval entry        Session A              Session B              WaitSessions (optional)
 │ submit ──────────────────────▶ turn starts
 │                               │ CreateSession ──▶ create and accept the first input
 │                               │ turn ends            │
 │                                                     │ Write needs approval
 │                               PermissionRequested ──┼─────────────────▶ needs_attention
 │             ◀─ requestPermission(sessionId=B) ──────┤
 │ ◀ panel ─────┤                                       │ waiting (does not occupy A)
 │ choice ──────▶│ ── result ─────────────────────────────▶│ tool executes or receives the denial
 │                                                     │ turn continues
```

Rules:

- The approval entry has a single owner: registered when the TUI mounts, unregistered on unmount, no longer switched per submission. While unregistered (starting up, already unmounted), it still fails closed with denial.
- Only the user can answer. A has no approval entry, and `WaitSessions` only reports `needs_attention`; after the user approves, B continues running and A can wait again.
- Source labeling compares only `request.sessionId` with the current main session: if different, show the background session ID above the panel; if the same, do not show it. Request IDs of the main session's subagents and workflow actors are already rewritten to the main session and are not shown; B's subagents show B. No new protocol fields or persisted state.
- All sources share one FIFO queue. The panel defaults to Deny selected; when it pops up while the user is typing, an accidental Enter only denies; the draft is preserved.
- When B is interrupted, the user switches the main session (`/new`, `/resume`, fork), or the process exits, the owner closes B, the broker's signal aborts, and the request is automatically removed from the queue.
- "Always allow in this project" writes to the rules of B's project. `CreateSession` validates that cwd equals A's workspace, so this is the current project, with the same semantics as main-session approvals.
- Headless background roots use the same headless broker: everything is denied except the CreateWorkflow / AmendWorkflow gate bypass, consistent with the main session.
- Verification: see coverage matrix SCT08 for the real pseudo-terminal TUI case and the headless process case.

### 0.6 App: Create Retries Reuse the First Receipt's Directory

Symptom: the App's `CreateSession` retries with the same `requestId`, and the project's home directory changed between the two attempts. Measured in the 2026-11-03 local E2E (SCT06 red probe): the retry returned the same sessionId, but `workspacePath` became the new home directory; the Host started another agent process for the new home directory and sent the command to the wrong owner. Subsequent calls using this reference would all find the wrong owner. All local CLI processes share one session store and deduplicate by commandId, so no second CLI session was created this time; whether the Host left an orphaned reservation row under the new home directory was not verified at runtime.

Cause: commandId is derived from the caller and `requestId`, identical both times. The Host's create receipts are stored by `(workspace_key, client_id, command_id)`. On retry, App control re-resolves the project's current home directory, builds the target with the new directory, and looks up the receipt; not finding it, it reserves anew under the new directory.

```text
1st create(R)  commandId=C ─▶ home directory W1 ─▶ receipt (W1, client, C) → sess_A
                    ── user changes the project home directory to W2 ──
2nd create(R)  commandId=C ─▶ home directory W2 ─▶ receipt (W2, client, C) missing → reserve under W2, send to the W2 owner
                                              returns { sessionId: sess_A, workspacePath: W2 }   ← defect
After the fix: first look up the receipt by (client, C) ─▶ hit sess_A ─▶ directory from sess_A's task row (W1) ─▶ send back to the W1 owner for deduplication
```

Rules:

- The receipt is the retry's sole source of truth. Before creating, look up the receipt read-only by `(client_id, command_id)`, without workspace. On a hit, the target directory comes from the cwd, identity, and project of the task row corresponding to the receipt, without re-resolving the project's current home directory. A session's cwd does not change after creation (session-management invariant I2).
- When the matched task no longer belongs to this request's project, return `conflict` and do not create a new session under the new project.
- When the same `(client_id, command_id)` has receipts under multiple workspaces (duplicates produced before the fix), return `conflict` and do not guess which was first.
- With no receipt, follow the original path: resolve the home directory, and have the Host allocate and record the receipt at reservation time.
- The CLI request digest does not include execution context added by the Host at dispatch (`additionalDirectories`, dynamic-workflow and idle-tool switches). When only the directory lookup was changed before the fix, E2E measurement showed the retry returning to the original owner, but the additional directories the Host added from the new roots changed from `[]` to `[new root]`, and the same request was judged `proto.commandConflict`. `sessionId`, `workspaceId`, and the first input remain in the digest, and changing them still reports a conflict. A created session's additional directories do not change due to retries; roots changes take effect at the next resume (session-management invariant I16).
- No table-structure changes. Queries by `(client_id, command_id)` use a full table scan; the row count equals the historical creation count, so a single query's cost is negligible; add an index migration later if needed.

### 0.7 App: Wait Results for Long Turns

Symptom: a wait begins after the target session's turn rows exceed the snapshot tail window (60 rows):

- When the turn has ended, it returns `unknown` instead of `completed` / `interrupted` / `failed`.
- When the turn is waiting for approval, it returns `running` instead of `needs_attention`.

Cause: the Host looks for the `turnHeader` by `sourceCommandId` only in the subscription's first-frame tail window, and approvals also need that row's `turnId` to match anchor rows. Once the header scrolls out of the tail window, neither can be found. During observation, the header's `row.upserted` increments arrive as usual, so only the baseline at observation start is affected.

Fix: the CLI owner provides the current state of the turn corresponding to the command in the `commands/query` reply. The owner's projection retains all rows and is not limited by the tail window.

```text
Host observeAppOperation                         CLI owner (v4-gateway.queryCommands)
  subscribe (first-frame tail window of 60 rows)
  commands/query [{sessionId, commandId}] ───▶ inbox.query → ACK
                                              the first turnHeader matching sourceCommandId in the full projection
                                          ◀── { key, result, turn?: { turnId, state } }
  takeCurrent() takes the baseline
  header = row in the tail window ?? reply turn            (the tail-window row may be newer; prefer it)
  approval matching uses header.turnId
  subsequent increments: the header's row.upserted enters the window ─▶ follow the original determination
```

Rules:

- `turn` is an optional field, present only in the session bucket (`sessionId` non-null) when the owner's projection contains the command's header. The global bucket does not carry it.
- Turn state is monotonic: headers in the baseline and increments are all newer than or equal to the reply, so the tail-window row takes precedence, falling back to the reply.
- Both remote and local are bound by the "same version on both ends" compatibility gate, with no separate capability negotiation; when the field is missing, keep the original determination.
- Verification: the long-turn E2E in coverage matrix SCT06 (70 tool calls in one turn, a `timeoutMs=0` wait after it ends, and a bounded wait while awaiting approval).

### 0.8 Remove ReadSessionContext; Topic Resources Use ReadTopicResource (2026-11-03 Revision)

`ReadSessionContext` had three uses, now taken over by the entry points below:

| Original use                                                                                  | Current entry point                                                                                                                                                   |
| --------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `relevant` / `handoff`: read another session's history, optionally distilled by a small model | `ReadSession` (the `sessionId` form; see 0.1 and 0.2), read by the model itself                                                                                       |
| `topic` original text: read the Feishu topic original stored in the current session           | Topic increments are already given to the model as `text/plain` attachments with user messages; compatible reading of old `topicContext` originals is removed as well |
| `topic` + `attachment`: download files or images in the topic                                 | The new tool `ReadTopicResource`                                                                                                                                      |

The runtime reminder for `#sess_*` references now points to the `ReadSession` `sessionId` form and no longer mentions ReadSessionContext.

`ReadTopicResource`:

- Input `{ inputId?, messageId, index? }`, consistent with the resource indexes (A1, A2…) in historical attachments; `index` defaults to 0.
- Outputs a hosted file path plus `fileName`, `mime`, and `bytes`; the model then reads the file with Read and similar tools.
- Registration condition: registered only when the runtime injects `topicResourcePort` (App-hosted sessions), with delayed exposure. When the CLI registers tools it does not know whether the session is a bot session; bot identity exists only in each input's trusted intent. Non-bot sessions can therefore also see it, and calls error out for lack of an accepted topic authorization without reading other sources. The exposure scope is the same as the original ReadSessionContext.
- It downloads files locally and does not declare `readOnly`; `sideEffectScope` is `session`. Authorization follows the original logic: it recognizes only the current session's most recent real user input carrying `botGroupSource`; when `inputId` is passed, the resource must be in that snapshot's resource index; the Host port then validates by authorization ID.
- Workflow actors still have it disabled (consistent with the original ReadSessionContext).

Removal scope: the CLI tool definition, handler, the parts of the `session-context` module serving only this tool, the `read_session_context_*` model-call telemetry, related CLI tests, and E2E that verifies only this tool (the O07 timeout boundary and this item in the tool cross-matrix). Existing ReadSessionContext tool calls in old App sessions continue to display with the original read-only renderer, and the tool identity table retains the name.

### 0.9 App: Reading Cold-Session Bodies (2026-11-03 Revision)

Symptom: the App's `ReadSession` reads an unresumed historical session; `view=summary` succeeds while `view=messages` fails and returns `App control failed`. The model then simplifies the reference and retries, getting `Target is outside the trusted scope`.

Runtime evidence (2026-11-03, local machine, target `session_04bafa59…`; both sessions in the same project, data intact):

| Call            | Input                                                  | Result                                |
| --------------- | ------------------------------------------------------ | ------------------------------------- |
| `view=summary`  | full reference                                         | success                               |
| `view=messages` | the same full reference                                | `App control failed`                  |
| `view=messages` | the reference after the model itself removed `project` | `Target is outside the trusted scope` |

The third row is the normal rejection after the model passed a wrong reference, not a defect. The defect is the second row.

Cause: the two views differ in what they require of "whether the target is alive".

```text
view=summary  ─▶ Host task row + readAppLiveSummary (existing-only; degrades to unknown if unavailable)
                 does not require the target to have a record on the CLI side ─▶ success

view=messages ─▶ Host forwards the CLI's session/messages
                 first line requireSession(sessionId)
                 cold session has no record ─▶ sessionUnavailable
                 not a SessionControlError ─▶ uniformly wrapped as App control failed  ← defect
```

Section 0.2 already specified that standalone CLI reads do not require an owner and do not resume a runtime, but the App side had not adopted this rule. The removed ReadSessionContext read the session store directly, so it could previously read any historical session; this revision restores that capability on the App side. E2E previously read only freshly created active sessions and did not cover cold sessions, so this was not exposed.

Fix:

- `session/messages` with `direction=forward` (serving only session control's `ReadSession`) reads from the session store when the record is missing, without resuming a runtime, claiming an owner, marking as read, or changing CLI facts. When the session does not exist or has been soft-deleted, return `sessionUnavailable`.
- Cold reads project the active branch only by `session.revert`: with no active runtime there are no in-memory rewind events, consistent with the standalone CLI's cold-read criterion (`readVisibleMessages` in `cli-session-control`). Visibility filtering still uses the same `active-transcript` criterion.
- Cold reads do not backfill data URLs for historical images, keeping the `pixcode-artifact://` references. `ReadSession` on both sides takes only text parts, and backfilling would only inflate results (0.4 already recorded the incident of a page exceeding 32 KiB and being converted to a file reference).
- `direction=backward` (desktop paginated history) keeps its original behavior, still requiring an active record, without widening other consumers' read surface.
- Observability and the error surface are handled separately. Previously the real cause went only to `logger.debug`, which production builds do not persist, so neither callers nor investigators could see it; but protocol responses enter the model context and cannot pass through underlying exception text directly (it may contain local paths, remote addresses, or provider internals, and its wording is unstable and unclassifiable). Therefore:
  - Reverse RPC responses return only stable wording and error codes: `SessionControlError` uses its own code and wording, and everything else is uniformly `unavailable` + `App control failed`.
  - Expected failures are explicitly expressed by ports as `SessionControlError`. When reading bodies, the owner's `sessionUnavailable` and runtime unavailability map to `unavailable` + "Session transcript is not available to read", so the model knows to take a different approach.
  - Raw exceptions go to structured logs at `warn`, retaining trace correlation, and do not enter protocol responses.
- Verification: the cold-session read E2E in coverage matrix SCT02 (pre-seed a never-opened session; `view=messages` reads its body, and after the read the session still has no active runtime and is not marked read).

### 0.10 Guide the Model to Use `sessionId` and Make Out-of-Scope Rejections Self-Correctable (2026-11-03 Revision)

Symptom: when the model knows only a bare session ID, it still constructs a `session` full reference instead of using `sessionId`; after guessing fields wrong and being rejected by authorization, it receives only `Target is outside the trusted scope`, then keeps modifying the reference and retrying, making it worse.

Runtime evidence (2026-11-03 15:26, local machine): the same calling session failed `ReadSession` three times in a row; the logged input fields were `{view, limit, session}`, `{session, view, limit}`, and `{session, view}` — all three passed a full reference, and none used `sessionId`.

Two causes, handled separately:

1. **Not effectively guided**. Section 0.1 made the two an either/or choice, but both are optional fields in the schema, so on seeing `session` the model tends to assemble an object itself. The `#sess` reference reminder is injected only when `#sess_` appears in user input and does not trigger when an ID is given directly or taken from elsewhere.
2. **No self-correction after rejection**. `Target is outside the trusted scope` states only the outcome, not what to do next.

Rules:

- Tool instructions and field descriptions state clearly: `session` may only pass back verbatim a reference a tool returned, and must not be constructed or assembled; when only a session ID is known, `sessionId` must be used.
- When a target is rejected (`forbidden`) and the caller passed `session`, the error message appends a fixed guidance sentence: switch to `sessionId` and pass only the ID. The sentence is generic advice containing no paths, sources, or internal details, satisfying 0.9's error-surface constraints; the error code is unchanged.
- The guidance looks only at which field the caller passed, not whether the target exists, so it does not leak "whether that ID exists in another scope".
- Verification: core-package cases cover "guidance included when `session` is passed and rejected, guidance absent when `sessionId` is passed and rejected", plus the tool-layer instruction wording.

### 0.11 Tools Expose Only `sessionId`; the Full Reference Returns to an Internal Contract (2026-11-03 Revision)

Section 0.10 used wording to guide the model to prefer `sessionId`, which measurement showed was not enough. The model treated both `session` and `sessionId` as required and completed the reference with placeholder values:

```json
{
  "session": { "kind": "app", "sessionId": "dummy", "sourceServerId": "dummy",
               "workspacePath": "dummy", "project": { "projectId": "dummy", ... } },
  "sessionId": "session_18f18883641b08761914d1f73bebeb5f",
  "view": "messages", "cursor": "last", "limit": 20
}
```

It received two validation errors: `session.workspacePath` is not an absolute path, and "Provide exactly one of session or sessionId". It then changed `workspacePath` to a real path but still passed both, leaving only the second error. All 7 `ReadSession` calls in the turn failed.

The root cause is not unclear wording but **showing the model a nested object it cannot construct correctly**. The model truly needs only two approaches: when it does not know the ID, use `ListSessions` title fuzzy matching; when it knows the ID, give the ID directly. The full reference's existence gave it an extra option requiring 5 to 6 fields to be guessed correctly.

Rules:

- The input schema exposed at the tool layer contains only `sessionId` (required), not `session`. `strictObject` makes an extra `session` directly rejected rather than silently ignored.
- The full reference returns to an internal contract: the port and use-case layers still accept `session`, and `list/read` **return values** continue to carry the full reference for display and cross-layer routing. The model does not need to pass it back.
- Each `WaitSessions` operation likewise accepts only `{ sessionId, commandId }`.
- This is hiding, not deletion: `withSessionTarget` still produces the either/or port schema and additionally produces the tool-layer `sessionId` version; the two share one set of field definitions, without maintaining two copies.
- Cost: a bare ID carries no source information. The current implementation resolves IDs only within this Host or the local session store; IDs are UUIDs and do not collide within one scope. When multiple sources are integrated later, an explicit source parameter will be needed rather than re-exposing the full reference to the model.
- `sessionId` validation accepts two historical formats, both of which must be accepted: the current `sess_<UUID v4>`, and the 3.16 Host-persisted `session_<32hex>` / `session_<UUID>` (measured in the local store at 6006 and 139 entries respectively). Reads look up the original identity exactly, without rewriting the prefix to find another session, consistent with the Session identity compatibility section of the [session context specification](../session-context-tool.md).
- Format validation is not only about blocking wrong values: previously `sessionId` had no format constraint, so placeholder values like `"dummy"` passed the schema and were rejected only at authorization, with errors saying only out-of-scope and not revealing that the ID itself was wrong. Field descriptions also give examples of both formats and require IDs to come from tool results or the user, never invented.
- Verification: core-package cases cover "only `sessionId` passes", "extra `session` rejected", and "missing `sessionId` rejected", both legal formats and rejection of placeholder values / bare UUIDs / empty suffixes / path traversal, plus the same for wait operations; the tool-layer JSON Schema contains no `session` property.

### 0.12 Tool Names Unified to PascalCase (2026-11-03 Revision)

The 12 tools originally used snake_case (`read_session`, `send_to_session`, …). In the UI their cards all differed and contradicted each other:

| Original tool name                | Actual UI rendering                                                          | Cause                                                               |
| --------------------------------- | ---------------------------------------------------------------------------- | ------------------------------------------------------------------- |
| `read_session`                    | file-read card                                                               | matches `^(?:read\|view\|open\|cat\|head\|tail\|read_file)(?:_\|$)` |
| `open_session`                    | file-read card                                                               | same as above                                                       |
| `list_sessions` / `list_projects` | search card                                                                  | matches `^(?:search\|…\|list\|ls\|dir\|tree)(?:_\|$)`               |
| `create_session`                  | file-write card                                                              | matches `(?:^\|_)(?:edit\|…\|create\|save\|…)(?:_\|$)`              |
| The other 8                       | fallback card, with the name's first letter capitalized to `Send_to_session` | matched no rule                                                     |

The root cause is `resolveLegacyKindFamily` in `packages/ui/src/lib/toolIdentity.ts`: it retains, for historical sessions' `kind` field, a set of prefix heuristics matching on **underscore boundaries**. The new tool names were not in `PIXCODE_KNOWN_TOOL_NAMES`, so identity resolution reached this layer and `read_` / `list_` / `create_` / `open_` were treated as file and search actions. The fallback card's initial capitalization came from `renderers/fallback.tsx`.

Rules:

- The 12 tool names are unified to PascalCase: `ListSessions`, `ReadSession`, `CreateSession`, `ForkSession`, `SendToSession`, `WaitSessions`, `InterruptSession`, `RenameSession`, plus the App-only `ListProjects`, `OpenSession`, `SetSessionArchived`, and `SetSessionPinned`.
- This is also a structural fix, not just visual unification: PascalCase names have no underscores, so the heuristics' `(?:_|$)` boundary can never hold, and new tools of the same family will not be misjudged again. The repository's other built-in tools (`Read`, `WebFetch`, `CreateWorkflow`, …) were already PascalCase; this aligns with the existing convention.
- No snake_case aliases are retained. The model sees only one set of names; snake_case calls already persisted in old sessions display under their original names, without rewriting history.
- The permission rule name `session_control.<method>` is unchanged. It and tool names are two separate identifier sets; changing it would invalidate users' saved approvals a second time.
- Tool declarations, input schemas, permissions, result budgets, timeouts, and V4 projection are unchanged; the name change affects only new requests' tools sections, invalidating the cache once.
- Verification: CLI core cases assert the 12 names and the `^[A-Z][A-Za-z0-9]*$` shape; desktop E2E replay fixtures and assertions were renamed in sync and ran through for real. App business unit tests have been retired, and no new UI-side cases are added — every `resolveLegacyKindFamily` rule ends with `(?:_|$)`, which underscore-free names structurally cannot match.

### 0.13 Cross-Session Send Sources Carry Only `sessionId`; Titles Are Resolved by the Runtime Side (2026-11-04 Revision)

`SendToSession` leaves a "from session X" line under the target session's bubble. X was originally a snapshot of the initiator's title **at the moment of sending**:
`execution.ts` read `caller.title` into `source`, persisted with the canonical input and never updated afterward.

Incident (local machine, 2026-11-04): the initiator `sess_6def0094` is now named "Find the weather session and ask about Hong Kong weather", but under the bubble its first prompt's original text is displayed. The reason is that session titles have three tiers, `titleSource: default | generated | custom`, and the `default` tier's "title" is the first prompt; the send happened during the initiator's first turn, when the generated title had not yet appeared (the target finished replying at 11:24:59, and the initiator's title settled only at 11:25:06). The snapshot therefore remains forever at the `default`-tier version.

```text
Initiator's first turn in progress (titleSource=default, title = first prompt's original text)
   │
   ├─ SendToSession ──> source: { sessionId, title: <default-tier title> } ──> persisted
   │
   └─ First turn ends, generated title settles (titleSource=generated)
          snapshot is not written back; the bubble forever shows the prompt's original text
```

Rules:

- `source` carries only `sessionId`. `title` is retained as an **optional** field, used only to read data persisted before the change; new data no longer writes it. This is not deletion: already-persisted rows must continue to display.
- Titles are resolved by the runtime side by `sessionId`, falling back in order to the persisted old `title` and then to `sessionId` when resolution fails. This both obtains the current title and preserves readability when the source session is unreachable (deleted, or in another project and not loaded).
- The source hint is clickable and jumps to that session. The `workspacePath` needed for the jump comes from the same source as the title — both from the render side's loaded task cache; if it cannot be resolved, it is not clickable, with no path guessing and no cross-Host probing.
- **Why not keep the snapshot as a "historical fact at send time"**: the `default`-tier title is the prompt's original text, not a name a person gave the session; as a historical fact it has no value and instead makes users think it is a bug. The real historical fact is `sessionId`.
- **Rows only emit intent; navigation is still performed by the existing owner**. Between a session row and the App top level sit multiple layers such as `SessionPane` / `WorkbenchPane` / `V4ChatPane`; passing callbacks layer by layer would bind a display component to the shell structure. Instead, reuse the navigation event module to send one request, subscribed to and executed by `useWorkspaceTaskNavigation` (the sole holder of `handleSelectTask`) — the same "external request → existing navigation owner" shape as the App control tool `OpenSession`. The sole owner is unchanged, and no second navigation path is added.

Future modification constraints:

- Do not write amplifiable derived display fields (titles, status, unread counts) into the persisted `source` again. Persistence holds identity only; display is resolved on the runtime side.
- When the source session cannot be resolved, it must remain readable and non-clickable, and must not degrade into blankness or a fake jump.

### 0.14 Parameter Closure: The Model Invents No Identifiers (2026-11-04 Revision)

Section 0.11 removed the full reference from the tool surface, leaving only `sessionId`, on the grounds that "the model cannot correctly construct a nested object it has never seen".
That principle was applied only to `sessionId` at the time. After tracing all 20 parameters back to receipts one by one, the same class of problem was found in 5 more places.

There is only one criterion: **every value the model fills in comes either from a tool receipt, from the user, or from its own decision (body text, title,
query terms, view, pagination). There is no fourth kind.** Any parameter requiring the model to "make one up" is a design defect, not a wording problem.

#### Tracing Results

| Parameter                                                                 | Can it be obtained exactly                                                                                       | Disposition                                                           |
| ------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------- |
| `sessionId`                                                               | ✅ `session.sessionId` from `ListSessions` etc.                                                                  | Keep (0.11 added the description)                                     |
| `project`                                                                 | ✅ `projects[].project` from `ListProjects` can be replayed verbatim                                             | Add a description stating it must be replayed                         |
| `cursor`                                                                  | ✅ the previous page's `nextCursor`                                                                              | Add a description                                                     |
| `commandId`                                                               | ✅ `operation.commandId` from create/send                                                                        | Add a description and align the receipt shape                         |
| `atMessage`                                                               | ⚠️ source is `messages[].id` from `ReadSession(view=messages)`; **the names do not match**                       | Add a description naming the source field                             |
| `expectedExecutionId`                                                     | ⚠️ source is `executionId`; the names do not match, **and the source field is optional** (absent when idle)      | Add a description and explain that absence means nothing to interrupt |
| `prompt`, `title`, `query`, `view`, `mode`, `limit`, `archived`, `pinned` | ✅ decided by the model itself                                                                                   | Unchanged                                                             |
| `requestId`                                                               | ❌ by definition requires the model to invent it                                                                 | **Remove from the tool surface**; see below                           |
| `model`                                                                   | ❌ no tool in the session tool group returns a model list                                                        | **Include `ListModels` in the session tool group**                    |
| `cwd` (CLI `CreateSession`)                                               | ❌ the only legal value is the bound workspace, which the tool itself knows                                      | **Delete**                                                            |
| `workspace` (`ListSessions` filter)                                       | ❌ requires `ListSessions` first to obtain, yet it exists to filter `ListSessions`                               | **Delete**                                                            |
| `host` (`ListProjects`)                                                   | ❌ no tool returns a source list; omitting it = search all connected sources, which is the correct behavior      | **Delete**                                                            |
| `uiTarget` (`OpenSession`)                                                | ❌ is an Electron window id (`window:<id>`); omitting it = the initiator's window, which is the correct behavior | **Delete**                                                            |

The four deleted parameters are all **optional or single-value parameters; deleting them loses no capability** — the default behavior is the correct behavior. Keeping them only induces
the model to invent a value and then fail. `uiTarget`'s real purpose is Host routing by bound window, which belongs to trusted context and should never have
involved the model; if `host` truly needs targeting in the future, the correct approach is to group `ListProjects` receipts by source.

#### `requestId`: Generated by the Tool, Replayed on Retry

The value of idempotency protection appears only on **retries**, yet its cost falls on every call: on the normal path the model must fabricate an id from nothing, and inventing ids
is exactly what it does badly — reusing the same one collides with `conflict`, and using a new one on retry creates duplicate sessions and duplicate messages.

```text
Before                                   After
──────────────────────────────────      ──────────────────────────────────
CreateSession(requestId: <model-invented>)      CreateSession(project, prompt)
                                           │  the tool layer uses this toolCallId as the request identity
                                           ▼
                                        the receipt carries requestId
                                           │
Retry: remember to use the same one (instruction-only constraint)      Retry: CreateSession(..., retryOf: <the one in the receipt>)
```

- The tool surface no longer has `requestId`; a new optional `retryOf` is added. The normal path has zero fields and cannot be filled in wrongly.
- The request identity is injected by the tool layer as `retryOf ?? toolCallId`. `toolCallId` is unique per call, so the first call naturally obtains a stable
  identity; a retry is a new toolCall and cannot obtain the same identity, which is exactly why `retryOf` exists.
- Receipts must **always** return `requestId`, including the `unknown` terminal state — precisely the moment reconciliation is most needed. When no receipt can be obtained (timeout or cancellation during execution), the identity is sent back with the error text; see 0.15 — this originally said "reconcile with `ListSessions`", but review proved that path requires the model to infer outcomes from state, and the cancellation wording still told it to use an identity it could no longer obtain.
- The port and use-case layers' `requestId` is unchanged and remains required: it is the idempotency key, just no longer provided by the model.

#### The Other Three Places

- **Receipt shape alignment**: `operation` was originally `{ session: <full reference>, commandId }`, while `WaitSessions` accepts
  `{ sessionId, commandId }`. The model's most natural action is to pass `operation` back verbatim, which `strictObject` inevitably rejects.
  Receipts gain `sessionId`, making verbatim replay valid. This is the gap left by 0.11 changing only the input surface without syncing the output surface.
- **`io: "input"`**: `z.toJSONSchema` projects by output by default, and `.default()` fields always have values in the output type, so
  `archived` and `timeoutMs` carry a `default` yet enter `required`, directly contradicting the tool description's "may be omitted".
  The tool input surface now uses `{ io: "input" }`.
- **`ListModels` joins the session tool group**: it was previously registered only inside the dynamic-workflow rollout gate, so with the rollout off, `model` had no
  discovery entry point. Session control assembly now registers it together, making `model`'s candidate set queryable.

#### Future Modification Constraints

- Before adding a parameter, ask: from which receipt does the model get this value? If there is no answer, do not add it to the tool surface.
- Do not substitute "add a description sentence" for "add a discovery chain". Descriptions can only explain sources; they cannot create sources from nothing.
- Any mechanism needing a stable caller identity should be injected by the tool layer from the execution context and returned in the receipt, rather than requiring the model to invent it.

### 0.15 When the Receipt Cannot Be Delivered, the Retry Identity Must Still Reach the Model (2026-11-05 Revision)

Section 0.14 removed `requestId` from the tool surface, having the tool layer inject `retryOf ?? toolCallId` and return it in the receipt. That chain holds only
when there **is a receipt**. Review found a regression: when a call fails before the handler returns, the model obtains no receipt and therefore no
retry identity.

```text
Before                                     After (0.14)
Model: CreateSession(requestId:"X")         Model: CreateSession(project, prompt)
      │                                          │  requestId = the hidden toolCallId
      ├─ submitted to owner ─┐                        ├─ submitted to owner ─┐
   60s timeout ✗            │ owner accepted        60s timeout ✗            │ owner accepted
Model sees: timed out      │                  Model sees: timed out (no requestId)
Retry: requestId:"X"      │                  Retry: new call → new toolCallId
      └→ same commandId → returns the original receipt ✓            └→ new commandId → creates another session ✗
```

Before the change, the id the model invented was written in its own tool_use input and could be reused after failure; after the change, that path is broken. Checking each
failure mode:

| Failure mode                                                 | What the model sees                                                                                            | Was identity available before the change |
| ------------------------------------------------------------ | -------------------------------------------------------------------------------------------------------------- | ---------------------------------------- |
| Exception inside the port (after submission)                 | the port already converted it into an `unknown` receipt carrying `requestId`                                   | ✅ unaffected                            |
| `SessionControlError` (out of scope, parameter errors, etc.) | error text                                                                                                     | not needed: all occur before submission  |
| **Timeout during execution**                                 | `Tool execution timed out after 60000ms`                                                                       | ❌                                       |
| **Cancellation during execution**                            | the original wording told the model to "reconcile with the original identity", which it could no longer obtain | ❌                                       |

The most likely trigger is `CreateSession` on a cold Host (which must spin up an agent process), and its consequence is also the heaviest: one whole extra session.

Rules:

- Tools may declare `describeUnsettledCall(input, toolCallId)`, returning reconciliation guidance appended for the model. The executor calls it on
  the two errors **timeout during execution and cancellation during execution**, appending the guidance to the same error text. Only write tools accepting `retryOf`
  declare it; the guidance gives `requestId=<id>` and requires using it as `retryOf`, not starting a new request.
- It applies only to these two errors, because only they interrupt the handler after "the request may already have been accepted". Permission-stage cancellation occurs
  before the handler, when the request has not been submitted and no identity is needed.
- When appending, generate a new error of the same type, copying the original error's type, context, cause, and stack, **without modifying the original object** (the handler's
  thrown error may be shared), and without wrapping another cause layer — that would make two duplicated timeout texts appear in the error details.
- The cancellation wording no longer says "reconcile with the original identity"; the identity is given by the guidance above.

Approaches not chosen:

- **Reconciliation only** (after a timeout, ListSessions / ReadSession first, then decide): does not touch the executor, but requires the model to infer outcomes from state;
  `SendToSession` would have to find its own prompt in history. Weaker than giving the identity directly, when the identity is already in the tool layer's hands.
- **Generating `requestId` from a content hash**: would misjudge legitimate operations like "deliberately sending continue twice in a row" as duplicates and silently swallow the second.

#### `ListModels`: Register Only with a Consumer, and Exclude from Cold-Recovery Criteria

Section 0.14 moved `ListModels` out of `DYNAMIC_WORKFLOW_TOOL_NAMES`, fixing the cold-recovery misjudgment, but left it registering in sessions with **no
consumer** at all (rollout off and no session control bound, e.g. subagents), with a description still telling the model to fill in two nonexistent tools.
The original author put it on the rollout list precisely to prevent this situation.

That list originally served two purposes at once, and the two have different correct answers for `ListModels`, so it must be split:

| Purpose                            | Correct behavior for `ListModels`                                                                                             |
| ---------------------------------- | ----------------------------------------------------------------------------------------------------------------------------- |
| Registration gate                  | Register only with a consumer: rollout on (`CreateWorkflow` present) **or** session control present (`CreateSession` present) |
| Cold-recovery activation criterion | Excluded: calling it once just to pick a model does not show the session used workflows                                       |

`ListModels` remains outside the list (keeping the cold-recovery criterion correct), and the registration gate adds a "skip when there is no consumer" condition.
When session control is present, it remains unaffected by the rollout switch.

#### Future Modification Constraints

- Any write tool needing a stable caller identity must cover both the "receipt exists" and "receipt cannot be delivered" paths. Returning the identity only in the receipt
  amounts to hiding it at the very moment reconciliation is most needed.
- Before adding a "list"-style constant, enumerate each of its consumers; when consumers give different answers for the same member, they should not share one list.

## 1. Objects and Boundaries of the Two Runtime Positions

| Dimension                | Standalone CLI tools                                                                          | App tools                                                                                                |
| ------------------------ | --------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------- |
| Usage position           | Agents in the standalone TUI / headless CLI                                                   | App-hosted Agents, including remote workspaces used through the App                                      |
| Operated objects         | Standalone CLI root sessions within the current machine, user, and authorized workspace scope | The App's product sessions, i.e. sidebar tasks and their associated CLI sessions                         |
| Entry point              | `CliSessionControlPort`                                                                       | `AppControlPort → Host AppControlService`                                                                |
| Fact owner               | The corresponding CLI session runtime and session persistence layer                           | The CLI manages session facts; the Host manages projects, archiving, pinning, unread state, and grouping |
| Environment dependencies | Does not need the App started                                                                 | Needs its App Host; navigation also needs the target UI                                                  |
| Default scope            | Read: the local CLI session store; write: hosted roots, with no cross-terminal claiming       | List discovery covers accessible sources; same-Host operations are not isolated by project               |
| Registered tools         | The shared 8                                                                                  | The shared 8 + the App-only 4                                                                            |

The two runtime positions register the same set of tool names while retaining two kinds of target references and permission boundaries; the underlying layer can reuse existing primitives such as message reading, command admission, result structures, and validation. The standalone CLI is not forced onto the App Host, and no two copies of session state are maintained.

The tool set is determined by the trusted startup/assembly context; the model cannot switch it by passing `mode=app|cli`. Although Agents running in the App are also CLI processes, they are still fulfilled by the App implementation with the App-only tools additionally registered; the standalone CLI registers only the shared tools. When a target capability is missing, refuse explicitly without automatically falling back to the other implementation.

```mermaid
flowchart TB
  A[Agent in the standalone CLI] --> B[The shared 8 tools]
  B --> C[CliSessionControlPort]
  C --> D[Standalone CLI session owner]
  E[App-hosted Agent] --> F[The shared 8 + App 4 tools]
  F --> G[AppControlPort / existing reverse RPC]
  G --> H[Host AppControlService]
  H --> I[App project and organization services]
  H --> J[App session owner / V4 commands]
  H --> K[Explicit UI navigation port]
```

## 2. Standalone CLI: 8 Tools

The following are the **model-visible** parameters (specifications 0.11 and 0.14): existing sessions are pointed to with only `sessionId`, and the full reference returns to an internal contract; identity, permissions, tool-call correlation, and request identity are all injected by the runtime and not left for the model to fill in. Write operations' `retryOf` replays the receipt's `requestId` only on retries.

| Tool               | Core parameters                                               | Behavior                                                                                                                                        |
| ------------------ | ------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------- |
| `ListSessions`     | `query?`, `cursor?`, `limit?`                                 | Reads root sessions in the local CLI session store: title, directory, recent activity, runtime reachability, and availableActions (see 0.2)     |
| `ReadSession`      | `sessionId`, `view` (summary / messages), `cursor?`, `limit?` | Reads any session's status or paginated history, without switching the current TUI or triggering execution                                      |
| `CreateSession`    | `prompt`, `model?`, `retryOf?`                                | Creates a standalone root session and executes the first input in the background, returning sessionRef and operationRef                         |
| `ForkSession`      | `sessionId`, `atMessage`, `retryOf?`                          | Creates another root session from a forkable stable history point and returns the new reference; does not automatically send input              |
| `SendToSession`    | `sessionId`, `prompt`, `retryOf?`                             | Submits input to a session hosted by the current manager, entering the original Core FIFO when busy; unregistered owners are explicitly refused |
| `WaitSessions`     | `operations`, `mode` (any / all), `timeoutMs?`                | Waits for the corresponding executions returned by create/send to end or need attention; 0 means query immediately                              |
| `InterruptSession` | `sessionId`, `expectedExecutionId`, `retryOf?`                | Stops the observed execution while preserving session history                                                                                   |
| `RenameSession`    | `sessionId`, `title`, `retryOf?`                              | Renames through the session owner's metadata interface                                                                                          |

Sessions created by `CreateSession` differ from sub-Agents: they have standalone root-session identities and continuable histories and do not enter the parent session's subagent registry. Existing sub-Agent tools such as `Agent/SendMessage/Task*` keep their original purposes.

The CLI in this phase does not include projects, the sidebar, archiving, pinning, unread state, sharing, or opening App windows. TUI switch/resume navigation is also not included in this batch of model tools, avoiding replacement of its own interactive session during tool execution.

The current implementation manages only root sessions created by this process's manager and sessions confirmed at startup as newly created standalone main roots. Resumed histories or reused existing IDs are marked `unverified-history` and are not automatically claimed as writable targets; arbitrary other terminals, cross-process discovery/sending, and global history management are not yet implemented. These limits constrain write operations only; list/read read the local CLI session store (see 0.2), and availableActions does not claim writability for unknown owners. Mailboxes, direct store writes, or repeatedly starting the same history must not be used to feign successful control.

Background roots are hosted by the initiating CLI's manager. Exit first closes admission, interrupts background executions, and waits for saving, then closes owned roots; borrowed main roots and the shared store are released by the original launcher. Continued execution after exit or request replay across restarts is not currently promised. Each manager defaults to at most 128 roots and 4096 request receipts; at capacity it refuses new requests while retaining existing receipts, without evicting inputs still needed for idempotent reconciliation. Ordinary stable build histories can fork; forks carrying session-level approval records, unknown permission fields, or unsafe history configuration are refused before copying.

## 3. App: 12 Tools

App tools operate product sessions in the sidebar. Current ordinary product tasks use the same `taskId=sessionId`, but the product list does not include all drafts, sub-Agents, and auxiliary sessions. Existing sessions are pointed to with only `sessionId` (see 0.11).

| Tool                 | Core parameters                                                        | Behavior                                                                                                |
| -------------------- | ---------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------- |
| `ListProjects`       | `query?`                                                               | Lists accessible projects and their devices, without starting Agents                                    |
| `ListSessions`       | `project?`, `archived` (exclude / include / only), `query?`, `cursor?` | Lists product sessions with status, ownership, and availableActions                                     |
| `ReadSession`        | `sessionId`, `view` (summary / messages), `cursor?`, `limit?`          | Reads status or messages in the background, without navigating or marking as read                       |
| `CreateSession`      | `project`, `prompt`, `model?`, `retryOf?`                              | Creates a product session in the project and submits the first input, without stealing focus by default |
| `ForkSession`        | `sessionId`, `atMessage`, `retryOf?`                                   | Forks from a stable message point to create a product session; does not automatically open or send      |
| `SendToSession`      | `sessionId`, `prompt`, `retryOf?`                                      | Submits follow-up input to an existing session, without switching the current session                   |
| `WaitSessions`       | `operations`, `mode` (any / all), `timeoutMs?`                         | Waits for the corresponding executions to end or need attention; 0 means query immediately              |
| `InterruptSession`   | `sessionId`, `expectedExecutionId`, `retryOf?`                         | Stops the specified execution, without archiving or deleting                                            |
| `RenameSession`      | `sessionId`, `title`, `retryOf?`                                       | Changes the session title                                                                               |
| `OpenSession`        | `sessionId`                                                            | Opens the session in the UI bound by the trusted context                                                |
| `SetSessionArchived` | `sessionId`, `archived`, `retryOf?`                                    | Archives or restores; does not stop execution                                                           |
| `SetSessionPinned`   | `sessionId`, `pinned`, `retryOf?`                                      | Pins or unpins                                                                                          |

The two runtime positions share 8 tools, and the App additionally has the 4 for project listing, opening, archiving, and pinning. Same-named tools' targets are not interchangeable: the standalone CLI acts on standalone root sessions within the bound workspace (accepting no `cwd`; the only legal directory is the bound workspace), while the App acts on product sessions under project/source.

This batch adds neither the `get_app_capabilities` nor the `get_operation` model tool. Capability filtering is handled by startup assembly, and targets' availableActions return with list/read; operation queries are exposed by `WaitSessions(timeoutMs=0)`. availableActions expresses requestable intent, while live guards can still refuse inapplicable states. App bodies and control operations are bound to their Host, retaining existing tool permissions and target guards; lists can discover other connected sources, see section 3.1.

App navigation opens only tasks already in the current catalog projection; when the target has not yet appeared or is filtered out by archiving, return `project.task-not-found`. Read-only execution summaries do not start runtimes, and interrupt is not advertised when a verifiable foregroundExecutionId is missing. Observation-buffer overflow, insufficient history correlation, or owner generation changes return unknown, without inferring success from old idle states.

Future candidates: App read/unread state, grouping, moving between projects, and sharing; automation, goals, usage, and panels; worktrees and environment migration. They are not counted among the 12 above and are not expanded in this round.

### 3.1 Cross-Project Read-Only Discovery Fix (2026-10-23)

User feedback: when a global session with no project ownership searched for "novel", it listed only itself, while "2000-character novel writing" actually existed in another sidebar project. Real reverse RPC showed all four queries empty, empty queries returning only the current root, and listProjects empty; the cause was discovery operations wrongly reusing the caller project/workspace authorization of body reads and write operations, excluding targets before title matching.

Fix contract:

- The App's `ListProjects` and `ListSessions` use an independent read-only discovery scope injected by the Host. By default they query project and product-session metadata in the current App's connected and accessible sources, including uncategorized sessions; the caller's project or temporary workspace is no longer a default query condition.
- An explicit `project` can still narrow to a specified project; an explicit `workspace` still lists only uncategorized sessions within that source and workspaceKey, and the two are mutually exclusive. Sources and projects come from current connections and existing project entry points; model parameters cannot establish connections, enumerate unadded remote projects, or expand permissions.
- Queries remain substring matches on case-normalized titles, without searching bodies, translating English keywords into Chinese, adding SQL concatenation, or a second search index. Archiving filters, pagination, and source/workspace/session identities remain explicit.
- Project and session lists return `searchScope: { scopes, unavailableSources }`. `scopes` are the host/project/workspace scopes actually read successfully; each `unavailableSources` item is `{ sourceServerId, reason }`, with reason using safe stable codes carrying no connection configuration or raw exceptions. An empty list can only be interpreted as no matches within these scopes; partial source failures must not masquerade as the whole App having no sessions. After all source reads complete, one self-consistent snapshot from the catalog owner makes the final catalog authorization determination; it can only narrow the initially bound scope, then synchronously checks connection generations and constructs the result, without continuing to wait between per-source revalidations. Entries removed in the snapshot or results whose final connection validation has lapsed are excluded; catalog changes after the snapshot are left to the next call, with no promise of cross-source atomic snapshots. Cancellation or caller connection generation changes still refuse.
- Projects are organization and filtering conditions, not permission boundaries within the same Host. App root sessions' `allowedScopes` use their Host; reads, explicit opens, and other session operations no longer require caller and target to share a project/workspace. Real target identity, source, connection generation, existing tool approvals, and CLI execution guards continue to be validated. Cross-source discovery still does not imply cross-source operation routing, and no routing mechanism is added this time.
- The archiving default `exclude` is retained. Tools query unarchived first; only after not finding the target do they explicitly query archived with `only`, and when the user explicitly asks for archived items they may query directly. The Host does not implicitly re-query or override filter values explicitly passed by the model.
- The local window Host can aggregate its own and connected remotes' added projects; remote Agents' reverse RPC executes on their Server Host, and that environment declares only its Host's discovery scope, without falsely claiming to enumerate the desktop's other sources. When an old remote does not support project snapshots or an entry has no stable projectId yet, report unsupported explicitly, without implicitly migrating entries or starting connections.
- The Project/Task owner still holds the sole project and organization facts, and the CLI still holds body and execution facts. Queries use only existing project services, without starting Agents, writing stores, marking as read, navigating, or establishing caches or execution queues. Desktop and mobile receive the original session tool results; no new navigation events.

```text
Host current connections and project entries → read-only discovery scope → project snapshot → title filtering → list + searchScope
Host source and real target → existing tool permissions / owner guard → body reads / execution / organization / explicit navigation
```

Regression SCT07 covers projectless roots discovering Chinese titles across projects, explicit project filtering, partial source unavailability, same-path identity isolation, and same-Host cross-project reads, explicit opens, and original execution guards; both ends keep focus during reads, and explicit opens navigate only the target UI. Runtime evidence is recorded in the coverage matrix.

## 4. Differences Between Same-Named Intents

| Intent      | CLI                                                                                                      | App                                                                                                                                           |
| ----------- | -------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------- |
| create      | Specifies a real cwd, with configuration from standalone CLI settings; creates a background root session | Specifies a project, with the Host prepare/reserve fixing cwd and ownership; configuration comes from the target project and session settings |
| list        | Root sessions with verifiable source in the current manager                                              | The Host product-row set and CLI activity projection, including organization state                                                            |
| send        | Routes to the registered standalone owner; unknown owners are refused                                    | Routes through its Host's existing V4 service and owner/lease                                                                                 |
| fork        | CLI history and fork-point configuration, with the CLI managing the new history                          | Satisfies both product ownership and stable fork rules                                                                                        |
| read        | The CLI session persistence interface or existing runtime queries                                        | Metadata prefers the Host index; bodies use CLI read-only queries                                                                             |
| Permissions | Local user, workspace, and standalone runtime authorization                                              | App call context, project/device scope, and target session permissions                                                                        |

Identical local paths do not establish that sessions in the two runtime positions can control each other. Both source and current execution owner require trusted evidence; when they cannot be confirmed, return only provable status and unavailability reasons. Before resuming a history, it must be guaranteed not to be executing under another owner; "temporarily unreachable" must not be interpreted as "can be resumed in a new process".

## 5. Shared Semantics

### 5.1 Creation, Forking, and Sending

First-phase create requires a first `prompt`, narrowing to explicit use cases other than empty drafts. The App follows the existing `createSession(firstInput)` composition path; organization-ownership reservation, CLI creation, and model execution are still not cross-layer transactions. Creation success and first-send acceptance are reported separately; partial failure or unknown results do not permit generating a new session again.

`fork` requires an explicit stable message boundary and does not copy running queues, tool handles, or permission approvals. CLI and App control forks refuse, before owner submission, history boundaries carrying session approval records, unknown permission fields, or non-build or Plan states; ordinary UI forks keep existing configuration-inheritance behavior. Refusal must not be called "clearing grants after copying". If the runtime does not support a boundary, return unavailable; forking is not implemented by copying database files. Workspace checkpoints and file rollback keep existing owner semantics and cannot automatically modify a workspace being shared.

When busy, send queues by default, admitted atomically by the target owner. Guidance, preemption, and implicit model switching are not among this batch's parameters. Sending preserves the target session's model/mode and tool permissions and does not inherit the caller's bypass permissions.

### 5.2 Operation References and Waiting

create/send return their scopes' sessionRef, operationRef, acceptance status, and actual delivery; repeated requests return the same result. fork/rename/archive/pin return that operation's result, without forcing all write operations to be modeled as model executions.

```mermaid
sequenceDiagram
  participant A as Calling session
  participant C as Corresponding CLI or App control entry
  participant O as Target session owner
  A->>C: create / send (requestId)
  C->>O: trusted target + stable command identity
  O->>O: unique-owner admission / deduplication
  O-->>A: accepted + operationRef
  A->>C: wait (operationRefs)
  C->>O: query + ordered subscription
  O-->>A: completed / interrupted / failed / needs_attention
```

- `accepted` means acceptance only; queueing cannot be reported as execution completion.
- wait binds to the input corresponding to create/send and cannot be substituted by the target having once been idle or by any terminal event. Use read to view current status only.
- `timeoutMs=0` queries the current result; bounded-wait timeouts return `timed_out + known status`. Cancelling a wait only releases the subscription and does not stop the target.
- Permission requests, user questions, and the like return needs_attention and legal viewing entry points, without providing tools to approve on the user's behalf.
- Waiting for the current root calling session's own future terminal state is forbidden; cross-session mutual waits must also be bounded.
- The App's `commands/query` returns ACKs; create commands are in the global bucket and must be correlated exactly using the ACK's child sessionId. The Host consumes the latest snapshot watermark after querying. The CLI publishes the corresponding command to the existing `pendingCommands` after durable input acceptance and before TurnStarted, removing it after start, rejection, or cancellation; that field is a derived fact of the original owner, not an execution queue. Subsequent correlation is exact via `turnHeader.sourceCommandId/state/endedAt`, queue, and activeWork. When the header has scrolled out of the snapshot tail window, use the owner-provided `turn` in the `commands/query` reply (see 0.7). With only a historical ACK and no current facts, return unknown without guessing success.
- The standalone CLI's operation-correlation capability must be checked against its actual runtime contract; it cannot be assumed that all standalone entries already use the App V4 gateway.

### 5.3 Identity, Idempotency, and Concurrency

Target references carry validated scopes and cannot use titles or paths alone. When only a session ID is passed, the trusted side resolves it to a full reference within this Host or the local CLI session store (see 0.1); model-reported workspaces or sources do not participate in authorization. App addresses use stable source/workspace/task; remoteSessionId is used only for the current connection. CLI references identify the authorized workspace, session, and its standalone owner route, with the concrete discovery protocol left to the CLI implementation design.

Caller identity, root session, turn/toolCall, connection generation, and permissions come from trusted context and cannot be self-reported by the model. requestId remains stable within the caller's namespace, and retries do not change command identity. The CLI manager retains request digests and receipts for this lifecycle; App execution commands store digests in the original CommandInbox's in-flight/live/settled entries, and changing body text or execution policy under the same key returns `proto.commandConflict`. Digests do not include issuedAt, re-read CAS watermarks, or rotating authentication material, and no separate ledger is built.

Conflict checks are bounded by the original owner's retention scope: when App cold-source recovery has only ACKs, it follows the original replay semantics and cannot claim to have verified complete content; rename/archive/pin are expected-value operations currently following the original owner's set behavior, without cross-restart requestId content-conflict guarantees. Callers must not use the same requestId to express a new intent. The App continues to reuse V4 revision/logEpoch; the CLI builds no second accepted queue.

Stops bind to actual execution IDs. The App's CLI foregroundExecutionId and the Host lease runId are different identities and are not substituted for each other. When the owner returns noop due to `guard.stopTargetChanged`, the tool must report rejected and cannot report an unexecuted operation with mismatched identity as applied. Timeouts mean unknown results, not non-execution; discard/unknown facts after restarts are returned by the owner, without automatic resending.

## 6. The Two Implementation Entries

### 6.1 Standalone CLI

`Standalone CLI tool handler → CliSessionControlPort → standalone CLI runtime / persistence queries / owner routing`.

Tool declarations and execution adaptation belong to the CLI project. The CLI control service does not depend on `packages/ui`, Electron, or the App tasks-index; it reads only verified roots' persistence interfaces, and writes go through the unique runtime owner. `createCliSessionControlRuntime` hosts this process's roots: first inputs go through App initialization, and subsequent inputs reuse the Core command FIFO. The V4 deferred queue of `sendInput(queueDelivery=queue)` has no consumer in the standalone CLI and cannot substitute for the Core FIFO. Cross-process discovery and arbitrary history resumption remain closed.

`SendMessage` currently operates local_agents within the registry; the disk mailbox reads reference content at hook time. Neither provides a complete standalone root-session control contract.

### 6.2 App

`App tool handler → AppControlPort → requestClient → Host handler → AppControlService → existing services / V4 commands`.

Reuse the existing reverse RPC mechanisms of AutomationPort and BrowserControlPort, adding narrow methods and strict input/output schemas. AppControlService lives in `packages/services`, while Main retains window/native, process, and forwarding responsibilities.

Existing reverse responses can bypass the serial request queue; ordinary loopback requests may not. Tools return admission first, with completion subscribed independently; cold-recovery/initialization paths must be measured to exclude wait cycles, and not all V4 commands can simply be added to a concurrency allowlist.

The App adapter already reuses project, list, title, archiving, and pinning services and completes UI-free full model-selection validation, navigation ports, and operation observation. Model/options reuse provider contract validation; new roots are fixed to ordinary build mode and do not inherit from the caller's Composer or bypass. The final Provider readiness gate remains managed by the Host. App tools register only when the trusted Host declares `appControlEnabled`; old Hosts default to off.

App read metadata does not start runtimes; bodies may start a read-only CLI on demand and allow the existing-only policy. Without a cursor, messages start from the earliest message, with subsequent pages read in time order by afterMessageId; limit is this page's count, not a recent-history window, and the beginning must not be missed because the underlying layer reads the tail by default. Only UI-visible messages are returned; see 0.4 for filtering rules. The old `getTaskSnapshot` resumes and cannot serve as a side-effect-free query entry. App open must be handed to the existing navigation owner; open/resume validation in the Controller itself does not mean the UI has opened.

Ordinary sidebar selections and `OpenSession` share the current UI's existing navigation history: `A → B → back A → forward B`, while mobile remains on the original session. Target existence follows the original task owner's determination, and history cannot be deleted because of an old list-cache miss; targets confirmed truly nonexistent are not restored, and only that one history item from this query is removed (exact workspaceKey + taskId), without bulk-deleting other positions; query failures or disconnections retain the original history and cursor. New selections during a query invalidate the old request, and late-arriving real results cannot overwrite the new selection. Navigation and history remain with the original owner, with no new state or recovery paths.

Desktop continuous and mobile replayable continue to keep independent connections, subscriptions, and recovery paths, pointing to the same owner and input queue. Background tool calls do not change that boundary and do not create actual viewing or read facts.

Cross-session send sources are injected by the trusted Host from the caller session into the existing input-source contract, persisted and projected with the canonical input. The receiver's bubble uses the existing source-hint position to display "from session …"; desktop, mobile, and recovery reads use the same source facts, without displaying tool sends as the user's own input or parsing message bodies to guess senders. Display titles do not participate in App-control request identity, avoiding same-requestId retry conflicts after caller renames; source session IDs and message bodies still participate in conflict checks.

## 7. Decoupled Architecture and Independent Testing Design

This section turns the functional split into code dependency boundaries. It recommends adding a lightweight `@pixcode/session-control` package retaining two independent application use-case modules, CLI and App; real-environment adapters go back to the CLI and services. This package is a testable business core, not a new runtime process, and does not take over session storage.

### 7.1 Runtime Calls and Source Dependencies

In the diagram below, solid lines indicate runtime calls and dashed lines indicate implementing ports declared by the core. At runtime, ports are called from the core; source dependencies always point from external adapters to core contracts, and the core does not import adapters.

```mermaid
flowchart TB
  CT[Standalone CLI tool entry] --> CU
  AT[App tool entry] --> RPC[Existing reverse RPC / Host entry]
  RPC --> AU

  subgraph Core[session-control: independently unit-testable business core]
    CU[CLI use cases\ncreateCliSessionControl]
    AU[App use cases\ncreateAppSessionControl]
    D[Shared pure rules\nreference validation · outcome determination · wait any/all]
    CP[CLI port contracts]
    AP[App port contracts]
    CU --> D
    AU --> D
    CU --> CP
    AU --> AP
  end

  CA[CLI production adapter] -. implements .-> CP
  AA[App production adapter] -. implements .-> AP
  CA --> CR[CLI runtime / history interfaces / owner routing]
  AA --> HS[Project / organization / V4 session services]
  AA --> UP[Explicit UI navigation port]
  CF[CLI in-memory double] -. test implementation .-> CP
  AF[App in-memory double] -. test implementation .-> AP
```

Source dependency rules:

```text
Tool entries / RPC / production adapters / startup assembly
                    ↓
       CLI use cases       App use cases       ← do not depend on each other
            ↘       ↙
             Shared pure rules
                 ↓
        Contracts, schemas, port types
```

- The core depends only on small schema foundation libraries and standard language capabilities, not on Electron, React, Zustand, the filesystem, databases, the network, the CLI runtime, or services aggregate entries.
- The core does not call `Date.now`, random IDs, `process.env`, or real timers; time deadlines, identities, and requestIds come from call boundaries or ports. Wait deadlines only limit call duration and do not infer business state.
- CLI/App use cases aggregate their own domain rules separately, without sharing one large manager via `if (mode === ...)`; only proven-consistent pure functions and stateless waiting logic are extracted.
- Production adapters only perform existing contract mapping, IO, identity/generation validation, and error conversion; product rules stay in use cases or the original authoritative owners, without being rewritten in tool handlers.
- Dependency injection uses ordinary function factories and TypeScript interfaces, without introducing DI frameworks, service locators, global singletons, generic event buses, or generalized Repositories.

### 7.2 Package and Module Layout

The implementation uses the following layout. Code is concentrated by responsibility, with files split by real reasons for change; no class layer is built for each tool.

```text
packages/session-control/
  package.json                    independent test/typecheck commands and restricted exports
  vitest.config.ts                Node test environment, no root-app setup
  src/
    contract/                     DTOs, strict schemas, errors, and ports
      common.ts
      cli.ts                      CLI references, 8 application operations, and CLI ports
      app.ts                      App references, 12 application operations, and App ports
      observation.ts              operation observation protocol
    domain/                       synchronous pure rules, no IO
      operation-outcome.ts
      reference-scope.ts
    application/
      common/                     generic wait orchestration, depending only on observation/deadline
      cli/                        CLI use cases such as create / fork / send / read
      app/                        App use cases and project/organization/navigation orchestration
    testing/                      in-memory ports, manual deadlines, controllable event sources
  test/
    control.test.ts               CLI/App use cases and authorization
    wait.test.ts                  snapshots, subscriptions, cancellation, and timing
    review-regressions.test.ts    output scope, terminal states, zero timeouts, and generic regressions
    isolation.test.ts             independent configuration does not load root-app setup

apps/pixcode-cli/packages/core/src/tool/session-control/       shared tool declarations and handlers
apps/pixcode-cli/packages/bootstrap/src/cli-session-control/   standalone CLI owner adapter
apps/pixcode-cli/packages/bootstrap/src/session-control/       App reverse RPC client
packages/services/src/app-control/                          App backend and Host assembly
packages/shared/src/app-control/                            dedicated reverse RPC schemas
packages/desktop/src/app-control-navigation/                 Host/Main/renderer separate-process entries
packages/ui/src/project-sidebar/useAppControlNavigation.ts  injection adapter for the original navigation owner
```

The package's public entries are `/contracts`, `/cli`, and `/app`, plus the test-only `/testing`. `/cli` and `/app` each export factories and their corresponding public APIs, without loading the other entry through a root barrel. `/testing` must not be referenced by production code.

Public contracts are divided into small interfaces by query, execution, organization, and navigation; factories can assemble them into caller-facing facades. At most 8/12 application actions are retained, without piling internal ports, auditing, or maintenance methods into the facade. Model tool names are separated from application method names: tool wording or name changes need not change business use cases.

Before adding source code, register controlled modules and the `contract < domain < app < adapters` hierarchy. The directory name `application/` corresponds to the architecture's app layer; CLI and App product use cases are both in this layer, and identical names must not be mistaken for different layers. Modules must provide `module.ts`, `contract.ts`, `contract.example.ts`, and `CONTRACT.md`; `contract.test.ts` is no longer uniformly required, and the CLI and independent core keep their own testing rules. Entry re-exports can be extremely thin, without copying schemas.

Initially only one new workspace package is needed: architecturally one core managed module plus controlled boundaries for the CLI/App adapters at both ends, without splitting every layer or tool into a package. The core has `requires: []`, and adapters declare dependencies on the core and actual owner modules; UI navigation modules are registered under the repository's UI rules. Although both ends' applications are in the same layer, mutual imports must still be additionally forbidden; layer checks alone cannot prove this.

The root `pnpm-workspace.yaml` already covers `packages/*` and CLI subpackages; direct consumer packages declare `@pixcode/session-control: workspace:*`. Installation follows the root workspace, and it cannot be assumed that independent installation in a CLI subdirectory will discover root packages. Prefer following the `@pixcode/model-option-map` source-exports precedent, with unit tests testing source directly; consumers' actual bundle/typecheck must be verified. If dist exports are adopted instead, build ordering must be explicitly added, and independent unit tests must not depend on a full desktop build.

### 7.3 Ports Divided by Reason for Change

| Port responsibility       | Semantics needed by the application core                                                                       | Production implementation and isolation benefits                                                                     |
| ------------------------- | -------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------- |
| Access / TargetResolution | Resolves current identity and scope into operable targets, refusing out-of-scope or source-mismatched requests | The CLI uses workspace/owner; the App uses project/source/attachment; the logics do not import each other            |
| SessionQuery              | Paginated lists, metadata, history reads                                                                       | Existing query implementations can be swapped without the core knowing SQL, snapshot storage, or V4 row formats      |
| SessionExecution          | create, fork, admitInput, interrupt, and rename, each a typed method                                           | The unique owner handles admission, deduplication, runtime status, and stop's final guard                            |
| OperationObservation      | Operation snapshots, ordered changes after the same watermark, disconnect invalidation, and release            | CLI/App each map authoritative facts into narrow results, without exposing the whole runtime event union to the core |
| AppProject / Organization | Project queries/creation preparation, archive, pin                                                             | Only App use cases depend on it; the CLI carries no optional project fields                                          |
| UiNavigation              | Opens validated App sessions in specified UIs                                                                  | An independent optional port; its absence affects only open, not background session functionality                    |
| Deadline                  | Establishes cancellable deadline waits                                                                         | Production uses timer facilities and unit tests trigger manually; it does not determine execution completion         |

These are responsibility groupings and do not require each row to correspond to a package or a class. Interfaces contain only methods the current tools need. Semantics of multi-step operations such as creating projects/directories remain explicit in use cases; adapters may call existing atomic services but cannot secretly add another compensation queue.

Recommended assembly shape (type names illustrative):

```ts
// Production and tests call the same factory; only the dependency implementations differ.
const control = createAppSessionControl({
  access,
  sessions,
  execution,
  observations,
  projects,
  organization,
  navigation,
  deadlines,
});

await control.sendToSession(trustedContext, {
  session,
  prompt,
  requestId,
});
```

`trustedContext` does not come from tool JSON. Across RPC, the host rebuilds it from the actual connection. App-context callers fall into two classes: model tools are the session class (carrying a root session, against which self_wait checks); trusted non-session clients such as extensions are the client class (without a root session, constructed by the Host's `bindClient`; see [extension process design §17.2](../plugins/extension-host.md#172-callers-session-class-and-client-class)). `CliSessionRef` and `AppSessionRef` use different static types and wire discriminator fields, parsed strictly at entries; TypeScript brands alone cannot prevent forgery or out-of-scope access.

Access returns the current scope and connection generation, and its result is not a persistently reusable license. App permission facts belong to the Host and execution facts to the CLI: before dispatch, the Host checks caller and target ownership from the same authoritative project snapshot and validates the current connection; passing this constitutes the command's authorization decision. The CLI then handles idempotency, queues, revisions, and execution guards at the original admission point, without taking over the project permission database. In standalone CLI mode, the manager already holding roots validates sources and owner generations.

When project moves or permission changes occur after this Host authorization, already-dispatched commands are not retroactively withdrawn; subsequent calls must rebind and revalidate. This boundary does not promise distributed atomic transactions between the project store and CLI execution. If the future requires "project changes must revoke dispatched-but-not-yet-executed inputs", an explicit revocation protocol must be added, and ordinary pre-checks must not be called atomic fences. Cancellation or owner generation changes likewise cannot disguise accepted commands as "never executed". State synchronization is not implemented by reading busy then writing, or by locking the whole control service.

create port results retain `creation=created|rejected|unknown` and `firstInput=accepted|rejected|unknown`, without combining them into one boolean. Stable request→session relationships stay with the creation/reservation owner, and input deduplication stays with the runtime; the new core does not save this persistent mapping. Queries and retries reconcile along the same identity, and multi-step failures do not automatically create again.

### 7.4 In-Flight State and Event Contracts

The new core owns only one call's cancellation state, wait result set, and consumed watermark; all of these can be discarded and rebuilt. It does not own a second session registry, accepted queue, idempotency ledger, or persistent completion state.

The observation port does not expose two uncoordinated `read()` and `subscribe()` methods. The contract is as follows (actual types retain CLI/App reference generics):

```ts
interface OperationFeed {
  // Guarantees no invisible event window between baseline and updates.
  initial: OperationSnapshot;
  updates: AsyncIterable<OperationUpdate>;
  close(): Promise<void>;
}

interface OperationObservationPort {
  open(
    context: TrustedContext,
    operation: OperationRef,
    signal: AbortSignal,
  ): Promise<OperationFeed>;
}
```

`OperationSnapshot` contains at least the complete operation reference, owner epoch, revision, and factual status; updates are subsequent facts with equal correlation or explicit invalidations. Fields are fully defined in boundary schemas and cannot depend on a global store.

Adapters use the original owner's subscription/snapshot mechanisms to fulfill `initial + ordered updates`. Without atomic primitives, attach the subscription and buffer first, then read a watermarked snapshot, delivering only changes in the same epoch with higher watermarks; on buffer overflow or epoch changes, invalidate explicitly and reopen under the original recovery contract, without reporting idle after dropping events. The core performs only the current wait's convergence and does not replace desktop/mobile projection reducers.

```mermaid
sequenceDiagram
  participant U as wait use case
  participant P as Observation adapter
  participant O as Authoritative owner
  U->>P: open(operation, signal)
  P->>O: establish subscription + obtain consistent watermark snapshot
  O-->>P: initial + subsequent facts
  P-->>U: OperationFeed
  U->>U: pure functions determine any/all and execution outcomes
  alt condition satisfied
    U-->>U: return that operation's result
  else deadline / cancellation / invalidation
    U-->>U: return timed_out / cancelled / unknown
  end
  U->>P: finally close (idempotent)
```

When multi-target waits complete, are cancelled, or any open fails, already-established feeds are all released; slow opens returning after cancellation must also close immediately. Deadlines cannot automatically stop target tasks through abort; once a mutation may have been accepted by the owner, post-cancellation results reconcile by receipt/unknown without automatic retries.

### 7.5 Unit Tests Run the Core Directly

From 2026-10-26, App business unit tests are retired under the [testing specification](../testing/unit-test-quality.md), including App-specific tests in desktop, services, UI, and shared plus helpers used only by them. `packages/session-control` also serves the standalone CLI and retains the approved core independent tests and test ports; CLI tests, App E2E, browser acceptance, and engineering checks continue. App production adapters do not restore independent business unit tests, and retired assertions are not automatically treated as existing E2E coverage.

Independent core unit tests use the same factory with programmable in-memory ports injected, covering actual business logic. Test code does not mock Electron, start the CLI, connect to databases or providers, or depend on user homes, real settings, or model credentials.

| Test layer              | What it verifies                                                                                         | Dependencies                                                                            |
| ----------------------- | -------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------- |
| domain unit tests       | Outcome classification, any/all, reference scopes, self-wait refusal                                     | Ordinary objects and pure functions                                                     |
| CLI use-case unit tests | cwd/permission validation, target routing requests, admission receipts, unknown-owner resumption refusal | CLI in-memory ports                                                                     |
| App use-case unit tests | Project preparation/ownership calls, reads without navigation, archiving without stop, UI unavailability | App in-memory ports                                                                     |
| wait unit tests         | Acceptance is not completion, old idle, no lost updates, any/all, timeout, cancellation and release      | Manual deadlines, controllable asynchronous event sources                               |
| CLI tool boundary tests | Schemas, trusted context binding, correct calls to corresponding facades, error/budget mapping           | Small facade doubles in the CLI project                                                 |
| CLI adapter tests       | Whether port semantics are fulfilled, real owner guards, RPC/storage/subscription behavior               | Real adapters and minimal runtime fixtures in the CLI project                           |
| App acceptance          | Production adapters, opening specified UIs, desktop/mobile delivery, unread and navigation side effects  | Existing E2E, browsers, or repeatable runtime scenarios; interactions must maintain E2E |

In-memory implementations do not rebuild a whole session runtime; they implement only the tested ports' minimal behavior and record facts. Do not copy the owner's deduplication/FIFO algorithms and test the copy: core unit tests assert only that stable command identities are passed correctly, with no control-layer retries or duplicate queues; true single-owner behavior, deduplication, and FIFO are verified by CLI owner tests and applicable App acceptance.

Core in-memory ports and retained CLI adapter fixtures obey the same port contract; App production adapters are verified through existing acceptance scenarios, without rebuilding retired Host unit-test fixtures. Especially check subscribe-then-snapshot update interleavings, disconnections/generation changes, feeds returned only after cancellation, and whether errors are swallowed as successes; branches lacking acceptance evidence honestly retain gaps. Independent tests advance ordering with deferred promises/manual events, not real sleep.

Standalone CLI cross-process owner routing is not yet implemented. Core unit tests prove only that use cases use ports correctly; this round's real App/Core/SQLite tests additionally prove this process's hosted roots' FIFO and exit persistence. Reachability from another terminal and cross-process concurrent resumption still need dual-process owner protocols and integration evidence and are not currently claimed as supported.

The independent core already provides the following executable commands:

```bash
pnpm --filter @pixcode/session-control test
pnpm --filter @pixcode/session-control typecheck
```

The package's `test` fixedly runs its own `vitest run --config vitest.config.ts`, collecting `test/**/*.test.ts` and `src/**/contract.test.ts`, without reading root-app setup or starting build chains. In-package Node tests prove no UI/process dependencies; import constraints prevent the Node environment from quietly allowing `fs/process` into the core.

Root Vitest registers only engineering and CUA, not App unit projects or `session-control`; root engineering affected runs do not handle core-package test selection. The core runs independently through the in-package commands above, and root typecheck retains explicit checks for the package. CLI aggregate tests have their own Turbo/build dependencies and are not assumed to automatically cover root packages; core and affected CLI tests run separately, and the App side verifies through existing acceptance entries. In-package unit tests do not replace engineering checks, CLI tests, or App E2E.

### 7.6 Architecture Gates and Completion Criteria

During implementation, register the controlled boundaries of core contract/domain/CLI application/App application and the adapter modules at both ends. CI checks the following dependency rules:

- The core must not import services, CLI core/bootstrap, Electron, React, or Node IO; new third-party dependencies require concrete purposes.
- CLI use cases and App use cases must not import each other, and domain depends only on contract; adapters call existing modules only through public contracts.
- The UI depends only on navigation contracts and its own existing navigation entries, without importing use-case implementations or server adapters.
- Tool handlers only parse/map/call, without directly accessing session storage or adding global state.
- Package exports, TypeScript projects, and architecture policy all restrict deep imports; necessary forbidden-import rules are added to lint/architecture checks, not left to directory naming alone.

The minimum acceptance for "independently unit-testable" is: installing dependencies alone suffices to run the package's use-case tests; there are no Electron, real CLI, database, user-configuration, or network prerequisites; and all key races can be constructed. Production adapter evidence comes respectively from retained CLI tests and App acceptance; completing the whole feature additionally requires applicable integration and E2E, which core unit tests cannot replace.

## 8. Authorization and Tool Declarations

Read permissions, creation/sending, stopping, organization management, and UI navigation are validated separately by target scope. Creating and submitting tasks to other sessions require explicit user intent or valid delegation, without repeated confirmation within already-authorized scope. Execution initiators cannot approve subsequent tool requests on targets' behalf.

Whether a tool is registered does not replace call-time validation; likewise, tool permission checks do not replace target owner validation. When user handling is needed but no interaction channel exists, return needs_attention/approval_required explicitly, without self-approval. Standalone TUI background roots have interaction channels; see 0.5.

The current `sideEffectScope=session` is protocol-only and may let workflows treat calls as pure results. Cross-session reads are recommended as `readOnly=true, scope=none`; dispatch execution and control writes conservatively use system in the first phase, with cache invalidation verified. The label must not be misused merely because the object is called a session.

## 9. Phasing and Acceptance Candidates

This round has been implemented with 8 CLI and 12 App entries. The wiring order and verification boundaries are as follows:

1. CLI: first list/read/rename, checking history scope and owners; then complete background root-session hosting and create/send/wait/interrupt; verify fork's stable boundaries last.
2. App: first ListProjects/list/read, reusing the product list; then create/send/wait/interrupt; finally connect rename/open/archive/pin/fork.
3. Both implementations reuse only proven-consistent primitives and structures; unification into one giant session manager is not required.

The user has approved implementing this design. The 8/12 tools are wired under this contract, with the background CLI using initiating-runtime hosting and exit close-out; targets not satisfying existing owner/fork guards are explicitly refused, without expanding original capabilities. The local cases below map to the formal catalog's SCT01–SCT06; semantics are accepted, with verification status recorded independently in the coverage matrix. MCP remains excluded.

| Draft candidate                      | Setup → Action → Assertion                                                                                                                                                     |
| ------------------------------------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| SC-D01 Tool sets                     | Standalone CLI and App startup → enumerate tools → each registers only its corresponding set; the model cannot switch mode                                                     |
| SC-D02 Reference isolation           | Two sources and same-path different owners → cross-pass references → explicit refusal, no fallback/duplicate runtimes                                                          |
| SC-D03 CLI active routing            | A standalone session executing in another runtime → send → only the original owner accepts; when the owner cannot be confirmed, no new resumption is started                   |
| SC-D04 CLI exit                      | Background root session running → initiator exits → close out under the final lifecycle decision with evidence; the current candidate is explicit interruption and persistence |
| AC-D01 Cold reads and offline        | Cold state, offline, same-path different Sources → list/read → exact isolation, no model execution/navigation/read-state changes                                               |
| AC-D02 Create retries                | Fixed requestId with lost ACK → retry → unique session and ownership, with first-send results reported independently                                                           |
| AC-D03 Cross-session sending         | Two sessions running → send/retry → unique admission and FIFO, without permission inheritance                                                                                  |
| AC-D04 Wait races                    | Completion occurring between subscription/snapshot → wait → no lost facts, old idle not treated as completion, timeouts do not stop                                            |
| AC-D05 Stops and restarts            | Execution switches or restarts → query/interrupt → new executions are not stopped, unknown inputs are not automatically replayed                                               |
| AC-D06 Explicit navigation           | Multiple windows and mobile coexisting → read/send/open → only open changes the specified UI; actual viewing follows original unread rules                                     |
| AC-D07 Authorization and generations | Different scopes, lapsed connections, in-flight revocations → operate → refuse before the owner or correctly mark accepted results, without reviving old state                 |

These are local candidate IDs, not passed tests. Existing App semantics may reference TSL19/20/23–26/29–32, A01/A11/A12, PD01–PD12, VPR02–VPR05, B01/B02/B08/B14/B16, J01–J05, PV4-01/02/03/06/07/07R/09/25, and RES01–RES06; this does not claim the new tools already have coverage. Before implementation, accepted scenarios are placed into the formal spec/catalog/matrix, then tested before coding; the CLI verifies under its own project, and App interactions cover desktop and mobile E2E.

## 10. Evidence and Impact Boundaries

App task/service, projects and Controller, V4 commands, CLI tool registration, and reverse RPC have been inspected and integrated. The standalone CLI adds this process's root manager, and real App/Core/SQLite creation, sending, FIFO, forking, stopping, and shutdown have been tested; cross-process owner routing is not implemented. This repository has no codegraph index, and no graph-depth computation was performed.

Key source code (line numbers correspond to the baseline):

- Standalone CLI startup/resumption: `apps/pixcode-cli/packages/cli/src/run.ts:601`; `apps/pixcode-cli/packages/cli/src/prompt-command.ts:243`.
- Sub-Agent message scope: `apps/pixcode-cli/packages/core/src/subagent/runner.ts:907`; mailbox: `apps/pixcode-cli/packages/core/src/hooks/session-mailbox.ts:16`.
- Product task/session same ID: `packages/shared/src/pixcode-task-types-core.ts:276`; main-task filtering: `packages/services/src/pixcode-agent/pixcodeTaskIndexSyncer.ts:1677`.
- Creation stable identity: `packages/services/src/pixcode-agent/pixcodeAgentService.ts:3868`; firstInput: `packages/shared/src/pixcode-protocol-v4/command.ts:54`.
- Controller: `packages/services/src/window-controller/windowController.ts:62`; actual navigation: `packages/ui/src/project-sidebar/useProjectTaskNavigation.ts:15`.
- Complete Submission validation: `packages/ui/src/v4/composer/composerSubmissionConfig.ts:13`; sending: `packages/services/src/pixcode-agent/pixcodeAgentService.ts:6249`.
- ACK and turn completion: `packages/shared/src/pixcode-protocol-v4/command.ts:435`; `packages/shared/src/pixcode-protocol-v4/rows.ts:68`.
- Reverse RPC precedents: `apps/pixcode-cli/packages/bootstrap/src/pixcode-protocol/automation-port.ts:35`; `packages/services/src/pixcode-agent/pixcodeAgentService.ts:2964`.
- Responses and request queues: `apps/pixcode-cli/packages/bootstrap/src/pixcode-protocol/transport.ts:218`; `apps/pixcode-cli/packages/bootstrap/src/pixcode-protocol/transport.ts:293`.
- Side-effect classification: `apps/pixcode-cli/packages/contracts/src/tools/contract.ts:40`.

The main impact is new tool registration/authorization and submission entries. State owners, CommandInbox, persistent facts, project organization, and UI navigation retain existing ownership; CLI cross-process owners are a new capability requiring separate proof. Both implementations' capability/port and owner call edges are constrained through controlled-module registration and dependency gates. The original specification's Group local limits have been superseded by the latest grouping contract, and old snapshot names likewise cannot prove the absence of resume side effects.

Independent package and test wiring evidence:

- Workspace scope: `pnpm-workspace.yaml:1`; CLI internal workspace: `apps/pixcode-cli/pnpm-workspace.yaml:1`.
- Neutral package precedent: `packages/model-option-map/package.json:1`; CLI consumer declaration: `apps/pixcode-cli/packages/adapters/package.json:110`.
- Core independent entries: `packages/session-control/package.json`, `packages/session-control/vitest.config.ts`; root engineering/CUA wiring: `vitest.config.ts`, `scripts/engineering-test-files.json`.
- Root typecheck explicit list: `package.json:60`; CLI aggregate runner: `apps/pixcode-cli/package.json:30`, `apps/pixcode-cli/turbo.json:49`.
- Agent build order: `scripts/build-desktop-agent-cli.mjs:31`; workspace installation boundary handling: `scripts/build-desktop-agent-cli.mjs:160`.

The modules above have been created and integrated into the workspace; the independent core, CLI tool/adapter tests, and dependency isolation gates have runtime evidence. Historical App business unit-test results do not represent current coverage after retirement; retained App SCT02/03 macOS desktop and 390px Web E2E have passing records. Real SSH/WSL/Docker, Windows/Linux, and cross-terminal control are outside the verified scope. Final runtime results and items awaiting verification are uniformly recorded in the [coverage matrix SCT section](../testing/conversation-session-e2e-coverage-matrix.md), without generating duplicate summary documents.

References:

- [Runtime boundaries](../agents/runtime-boundaries.md)
- [Conversation protocol declaration](../conversation-protocol-declaration.md)
- [Real-time sync and queues](../web-remote-control/task-realtime-sync.md)
- [Remote stable identity](r3-source-server-remote-architecture.md)
- [Project service contract](../../packages/services/src/project/CONTRACT.md)
- [Actual viewing and unread state](../task-list-refresh-semantics.md)
- [Project drafts and submission](../ui/project-task-draft-lifecycle.md)
- [Session case catalog](../conversation-session-case-catalog.md)
- [Coverage matrix](../testing/conversation-session-e2e-coverage-matrix.md)
