# Service development rules

This file supplements the [root rules](../../AGENTS.md). Before changing Agent/session/runtime behavior or process responsibilities, read the [runtime boundaries](../../docs/agents/runtime-boundaries.md), and consider both local desktop and mobile remote control.

## Logging

Agent/session/runtime logs use [createServiceLogger(scope)](src/logger/serviceLogger.ts) exclusively. Choose the level by real frequency and diagnostic purpose:

| Level | When to use                                                                                                                         |
| ----- | ----------------------------------------------------------------------------------------------------------------------------------- |
| debug | High-frequency protocol detail: raw NDJSON, part.delta, tool.updated, stream chunk statistics, per-tool traces                      |
| info  | Production lifecycle events: process start/exit, session create/close, permission results, provider readiness, one-time config load |
| warn  | Recoverable anomalies or degradation, such as session/close failures, a single retry, or a known stderr warning                     |
| error | Unrecoverable errors, such as process crashes, protocol handshake failures, or lost authentication                                  |

- Logs on the same order of magnitude as the message stream must use debug so production logs do not grow with traffic.
- debug is enabled by default only in local development runtimes; the criterion comes from [nodeEnv.ts](src/runtime-tools/nodeEnv.ts). It is a no-op outside development, and tests can override it through logger options. Use that shared criterion; do not infer development state from the shell's `NODE_ENV`.
- `PIXCODE_ENV` only expresses the product environment (test/production) and must not be used to detect the local development shape.
- RPC channel, command, and duration logging already exists in [logging middleware](../rpc/src/logging-middleware.ts); check the existing records before troubleshooting to avoid duplicate high-frequency logs.
