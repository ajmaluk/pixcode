# 07 — MCP The tool is still timed out while waiting for a service initiated by server (to be reproduced)

Status: needs-info

## Symptoms (presumed)

- MCP Tool timeout default 30 s. Server initiates the selection in a tool call and waits for the user to answer, the tool's deadline does not pause.
- The user answers more than 30 s, and the caller fails.

## Evidence

- Timeout:`apps/pixcode-cli/packages/core/src/mcp/index.ts:49`(`MCP_TOOL_TIMEOUT_MS = 30_000`).
- `ToolDeadline` It's... `pause`(`apps/pixcode-cli/packages/core/src/tool/executor/timeout.ts:37`) is driven only by the queuing of events requested by the model; The tool handler cannot get the deadline.
- Port: `apps/pixcode-cli/packages/adapters/src/mcp/index.ts:158`.
- This is the code reading conclusion, which has not been reproduced.

## Impact

User is required to fill in the information MCP tool, fails when the user is slow to answer.

## Direction of disposal (undetermined)

Rewind first. After confirmation, handler provides the "wait user" hook to the tool, suspending the executioner and the "adapter" set of hours while waiting.

## Source

2026-10-26 Developments MCP The branch reviews revealed. Release of baselines `2a04205f08` Existence, not introduction of the branch; The branch is not repaired.
