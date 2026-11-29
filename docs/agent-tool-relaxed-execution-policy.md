# Agent tool relaxed execution policy

## Background

Log investigation on 2026-06-29 showed that the first-layer cause of consecutive subagent failures was not that same-type `Agent` tool calls were rejected, but rather:

- `TodoWriteInputSchema` rejected multiple `in_progress` todos at the schema layer, causing `TodoWrite` to fail;
- After `executeToolSchedule` saw an earlier non-`concurrentSafe` tool fail, it generated skipped results for subsequent scheduling groups and stopped execution.

Both policies truncate subsequent tool calls produced by the model in one go ahead of time. To let the agent continue executing subsequent tool calls the model has already arranged, these two local policies are relaxed this time.

## Behavior

- `TodoWrite` no longer hard-rejects multiple `in_progress` todos at the runtime schema layer. `summary.inProgress` continues to count the real number.
- The provider-visible description of `TodoWrite` remains as-is and does not proactively prompt the model to write multiple `in_progress` entries.
- Tool scheduling executes in the existing `parallelGroups` order. After an ordinary failure in one group, subsequent groups are no longer automatically skipped; whether subsequent tools can run is still decided by their respective permissions, cancellation signals, handler errors, and scheduling groups.
- `turnControl.stopTurnAfterResult` is an explicit turn boundary. When a tool result requests stopping the current turn, subsequent scheduling groups no longer execute real handlers and generate cancellation results to close the provider-visible tool call history.

## Non-Goals

- The todo storage structure is not modified, and no id-based task store is introduced.
- The UI/TUI summary display policy is not expanded; if the interface currently only highlights one `in_progress`, this change does not alter that display semantics.
- Old policy code is not deleted. The old validation and skip branches are retained as comments, for convenient later comparison or rollback.

## Acceptance

- A `TodoWrite` with multiple `in_progress` entries can be written successfully and read back.
- In plan mode, when an earlier write tool is denied by permissions, subsequent read-only tools still execute and return real results to the model.
