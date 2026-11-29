#TodoRead / TodoWrite Tool Design

## Target

The Todo tool turns long task plans into session-level first-class status, instead of just relying on the markdown list in the assistant text. It serves three productionization goals:

- Long tasks can be continued: the current task list can still be read after resume.
- Progress observable: TUI, PixCode app-server, logs and subsequent session projections can render plans from the same state source.
- The model can be constrained: there can be at most one `in_progress` at the same time to avoid the disconnect between parallel narrative and real execution.

## Tool Division

### TodoRead

Read the todo list of the current session.

enter:

```ts
{}
```

Output:

```ts
{
  todos: TodoItem[];
}
```

Permissions and Side Effects:

- `readOnly: true`
- `sideEffectScope: "none"`
- `riskLevel: "low"`
- No approval required.

### TodoWrite

Replaces the current session's todo status with the complete list. Models should submit the complete list each time, rather than incremental patches.

enter:

```ts
{
  todos: TodoItem[];
}
```

Output:

```ts
{
  oldTodos: TodoItem[];
  todos: TodoItem[];
  summary: {
    total: number;
    pending: number;
    inProgress: number;
    completed: number;
  };
}
```

Permissions and Side Effects:

- `readOnly: true`: Do not touch workspace, git, network or system, only update session state.
- `sideEffectScope: "session"`
- `riskLevel: "low"`
- No approval required.
- Not concurrently safe: later writes in the same session overwrite previous writes.

## TodoItem schema

```ts
type TodoItem = {
  content: string;
  status: "pending" | "in_progress" | "completed";
  priority: "high" | "medium" | "low";
};
```

Field selection:

- `content` + `status` are the minimum fields of a plan entry.
- `priority` is consistent with the session `todo` table of PixCode v2 `session-persistence.md`.
- The in-progress display copy field (`activeForm`) will not be introduced for the time being to avoid the bifurcation of the first version storage schema and the model schema; it will be added as an L2 extension field when subsequent UI requires ongoing display copy.

## Verification rules

- `content` must be a non-empty string.
- `status` must be `pending`, `in_progress` or `completed`.
- `priority` must be `high`, `medium` or `low`.
- At most one `in_progress` in the same list.
- An empty list is legal and means clearing the session todo status.

## Storage Contract

Todo status falls in `SessionStorePort`, which is implemented by storage adapter and does not directly access the database or file system by tool handler.

Candidate port:

```ts
readTodos({ sessionID }): Promise<TodoItem[]>
updateTodos({ sessionID, todos }): Promise<void>
```

The SQLite adapter continues to use the `todo` table defined in `session-persistence.md`. `TodoWrite` uses a transaction to first delete the old todo of the session, and then write the new todo according to the list position to ensure a stable reading order.

## Failure path

- `SessionStorePort` not configured: `configuration_error`.
- Storage write failure: Bubbles up to storage/configuration related errors, and the executor records tool error events.
- Schema verification failed: the executor returned a structured tool error and did not update the session status.

## L2 landing range

### Implement verification (2026-05-08)

This round of verification confirms that the Todo tool chain has advanced from the minimal contract to the complete projection closed loop. In the future, these capabilities should not be repeatedly implemented as pure plan items:

- contracts implemented in `packages/contracts/src/tools/todo.ts` Zod runtime schema, JSON Schema derived from unity helper, `todoItemsFromToolResultContent()` and `formatTodoStateForModel()`.
- core has been implemented in `packages/core/src/tool/handlers/todo.ts` `TodoRead` / `TodoWrite` tool entry, session store port call, repeated `in_progress` checksum and public tool contract statement.
- storage adapter has been implemented in `packages/adapters/src/storage/session-store.ts` SQLite todo replacement writes and stable sequential reads.
- TUI has projected the todo panel from the `ToolCallResult` runtime event according to `docs/design/v2/tui-todo-display.md`; TUI does not read the session store directly.
- PixCode app-server has projected successful `TodoRead` / `TodoWrite` results into structured `sessionUpdate: "plan"` in bootstrap layer and replayed persisted todo plan before `resumeSession` and normal `prompt`.
- resume has read todo from `SessionStorePort.readTodos()`, injected the non-remindered `<system-reminder>`, and carried `resumedTodoCount` in the `SessionResumed` payload.
- Manual, auto and reactive compact share `compactActiveConversation()`, which reads the current todo and appends the non-empty todo status to the summary body before persisting the summary.

Corresponding test coverage:`packages/core/tests/todo-tool.test.ts`,`packages/adapters/tests/session-store.test.ts`,`packages/core/tests/runtime-tool-loop.test.ts`,`packages/core/tests/runtime-compact.test.ts`,`packages/tui/tests/tui.unit.test.ts`,`packages/bootstrap/tests/pixcode-protocol.test.ts` and `packages/core/tests/tool-contracts.test.ts`.

The first version has been implemented:

- contracts: runtime schema, JSON schema, output type, session store todo port.
- core: `TodoRead` / `TodoWrite` tool entry, schema verification, session store call.
- adapters: SQLite todo read/write.
- tests: storage persistence, tool handler success path, repeated `in_progress` failure path, tool contract projection.

TUI projection:

- `docs/design/v2/tui-todo-display.md` defines how TUI projects the current todo from the `tool_call_result` event of `TodoRead` / `TodoWrite`.
- TUI does not read the session store directly; it only consumes the serialized `{ todos }` output from the runtime event.
- The first version puts the todo panel below the normal input and keeps the height bounded.

PixCode app-server projection:

- The `plan` update of PixCode protocol client only accepts structured `entries` and cannot rely on the general `tool_call_update.rawOutput` to parse the JSON string of `TodoRead` / `TodoWrite` by itself.
- The bootstrap layer records `toolCallId -> toolName`, parses the serialized output after a successful `TodoRead` / `TodoWrite` tool result, and additionally sends the complete `sessionUpdate: "plan"`:

```ts
{
  sessionUpdate: "plan";
  entries: Array<{
    content: string;
    priority: "high" | "medium" | "low";
    status: "pending" | "in_progress" | "completed";
  }>;
}
```

- `tool_call_update` is still sent normally, so that the log and general tool UI remain intact; `plan` is a dedicated projection for the PixCode app-server todo/plan UI.
- If the tool result is truncated, the JSON is invalid, or the schema does not match, the `plan` is not sent to avoid projecting the incomplete state into the authoritative plan.
- `loadSession` / `resumeSession` After the session is successfully restored, if there is a todo in the session store, persisted `plan` will also be sent once, allowing the PixCode protocol client to restore the plan panel without a new tool call.
- Ordinary `prompt` will also resend persisted `plan` before starting execution. The PixCode protocol client will first clear the previous round of plan UI when the user continues to ask questions, so the agent must actively replay the current session todo to avoid the panel disappearing when the second message does not trigger TodoRead/TodoWrite.

Model context restoration:

- `resumeFromStore` reads the current todo from `SessionStorePort.readTodos` and injects a non-remindered `<system-reminder>` user message.
- Inject content using `Current session todo state (authoritative):` as a machine-readable title, item-by-item inclusion of `[status][priority] content`, to remind the model to treat it as the authoritative short-term plan unless subsequent `TodoRead` / `TodoWrite` is updated.
- `SessionResumed` event carries `resumedTodoCount` for logging and UI observation.
- Record `todo.context.read.failed` when todo reading fails, and resume itself continues execution.

Compact:

- Manual, automatic and reactive compact reads the current todo before persisting the summary.
- Non-empty todos will be appended to the compact summary body to ensure that the planned status will not be lost when resume or continue the conversation after compression.
- If there is no session store, the todo is empty or the read fails, the original summary remains unchanged.
