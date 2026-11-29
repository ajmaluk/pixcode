# capture_app timeout diagnostics contract

## Background

On macOS, `capture_app` traverses the target window's Accessibility tree in the Helper's asynchronous worker. When the target app is briefly unresponsive, the AX tree is too large, or the worker is queued, the call is cut off by the 8-second wall-clock fence. Previously the error said only "exceeded the 8 second wall-clock deadline", making it impossible to tell whether it stalled on window resolution, the first AX warm-up, the window tree, the menu tree, or a specific AX attribute read.

## Goals

- On timeout, carry the most recent structured diagnostic in the MCP error, so the model I/O trace can take evidence directly.
- The Helper also writes the same diagnostic to the controlled `--exit-log`, covering the product launch mode where LaunchServices discards stderr.
- Native diagnostics record only the phase, the last AX operation, node count, elapsed time, PID, and window id; they must not record control text, clipboard, tokens, sockets, window titles, or other user content.
- A normal fast capture writes no log; only a timeout writes one line, avoiding disk flushing per message traffic.

## Diagnostic fields

`captureAppDiagnostic(pid, windowId?)` is an additive native ABI returning, for the most recent matching capture:

- `phase`: the current/final phase, for example `capture_lock`, `window_resolve`, `tree_traversal`, `menu_traversal`, `native_complete`.
- `last_ax_operation`: the operation name recorded before entering the AX API that may currently be blocking.
- `nodes_visited`: the number of AX nodes whose reads have started.
- `elapsed_ms`: monotonic-clock elapsed time from N-API admission, including libuv queueing.
- `deadline_exceeded`: whether the native absolute deadline had been crossed when the diagnostic was read.
- `pid` / `window_id`: used only to bind the diagnostic to this request; they contain no authorization material.

When the diagnostic ABI is missing, returns an illegal shape, or reading throws, the original timeout error must still return normally; the diagnostic path must not change `capture_app`'s failure semantics.

## Log location

Both PixCode product and standalone launches pass `--exit-log <socket>.exit.log` to the Helper. On timeout the Helper appends one `[capture-app-timeout] ...` line; the original error text also appends the same field summary, so even if the log file is cleaned by the system, the model trace retains the diagnostic.
