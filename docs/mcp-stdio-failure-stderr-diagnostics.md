# MCP STDIO Failure stderr Diagnostics

## Background

In user feedback `ZCT-2071437415552278528`, two MySQL MCP servers both failed with `MCP error -32000: Connection closed`. That error only indicates that the MCP stdio subprocess closed the pipe and cannot determine whether the cause was `npx`, server parameter validation, environment variables, network, or the server itself crashing.

The existing adapter already listens to stdio stderr, but stderr is only written to debug logs. Production log export does not include debug by default, so tickets lack the MCP subprocess's original error before exit.

## Goal

- Retain the most recent stderr tail content of the stdio MCP subprocess.
- When `mcp.server.failed` occurs, output the most recent stderr as a warn context field.
- stderr must be length-limited to avoid high-frequency stderr flooding production logs.
- stderr must be desensitized to avoid writing credentials such as token, password, and authorization into logs.
- On successful connection, no additional warn-level stderr is output, keeping normal runtime logs quiet.

## Behavior Contract

- Each stdio MCP server connection attempt separately maintains an in-memory stderr buffer.
- The buffer only retains a fixed-length tail, used to locate the last error before startup failure.
- Debug-level `mcp.stdio.stderr` continues to output single chunks, but likewise uses desensitized text.
- Warn-level `mcp.server.failed` only attaches the `stderr` field when the buffer is non-empty.
- stdio env values are not recorded; env is still only passed through subprocess startup parameters.

## Verification

- Unit tests cover that when stdio MCP connect fails, the warn log contains the most recent stderr.
- Unit tests cover that sensitive fields in stderr are replaced with `[Redacted]`.
- `pnpm typecheck` and `pnpm lint` serve as boundary checks.
