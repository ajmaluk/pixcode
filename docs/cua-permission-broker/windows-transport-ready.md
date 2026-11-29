# Windows CUA Helper two-phase readiness

## Goal

A Windows named pipe has no Unix socket `.pending -> final` atomic handover semantics. On Helper cold start, the Host therefore needs to obtain a transport tuple whose authentication binding is already complete before functional initialization finishes, so the Agent can start the `pixcode-cua` MCP immediately; while the functional layer is still initializing, tool calls are answered by the broker with the retryable `broker_unavailable` to indicate warming-up.

## States and timing

```text
Host                         Helper                         Agent / MCP
 |                            |                               |
 | fork(socket, token)       |                               |
 |--------------------------->| bind + authenticate           |
 |                            |-- transport_ready ----------->|
 |<---------------------------|                               |
 | publish socket/token       | load native + build backend  |
 |--------------------------->|                               |
 |                            |-- ready + broker_info ------->|
 |<---------------------------|                               |
 |                            |                               | tool call
 |                            |<------------------------------|
 |                            | warming_up => broker_unavailable
 |                            |------------------------------>|
```

`transport_ready` means only that the named pipe has been bound by the current child process and its bearer-token authentication configuration is complete; it does not mean UIA, screenshot, or input capability is ready. `ready` still means the full health probe succeeded. When a legacy Helper sends only `ready`, the Host treats it as transport ready as well, preserving backward compatibility.

## Constraints

- The Host accepts only the exact child PID it forked and the pipe name it minted, and publishes the tuple to the Agent only after receiving `transport_ready`.
- Windows does not reuse a legacy pipe or fake an atomic switch by closing and rebinding; when the Helper fails or exits, the published tuple enters the existing recovery/recycle barrier.
- The Agent's MCP process stays alive; `broker_unavailable` may be used only for warm-up retries of requests not yet sent. Action requests still obey delivery-state and never automatically replay side effects that may already have been sent.
- A full `ready`/health failure still follows the original cleanup path; this plan only eliminates the stranded Agent produced by the 1-second window during a normal cold start.
