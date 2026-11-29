# Runtime unexpectedly exited session hint

## Background

The same workspace main session runs with all sub-agents in the same runtime process. app-server Inside. Process exit unexpectedly (e.g. Windows system can submit memory depletion, exit code) `0xE0000008`, do not write stderr:

- Desktop end only recorded in logs and stability telemetry `PixCode agent process exited unexpectedly` The interface does not contain any description;
- The session panel keeps an old snapshot and links 250 ms / 1 s / 3 s (reconnection pulls up a new process) and continues to walk while reconnecting the capsule count in the window, stopping buttons pointing to an execution that does not exist; Change the window to the wrong panel when all three failed, and the capsule still shows the running items in the old snapshot;
- The cold recovery after reconnecting CLI Entry: Rounds and tool call-out canceled, previous generation of sub-agent harvests `lost`, and in the next round, tell the agent. [Subagent, "Preceived from Runtime" Agent》](../../apps/pixcode-cli/docs/design/v2/tool/07-subagent.md)).

This page provides only how the interface describes "what happened" and does not re-write the session status.

## Status and time series

```text
Old app-server Host (process manager) Renderer (SessionPane)
  │ crash
  ├ stdio close ──► unavailable ───────────────────────────► store: connecting (keep old snapshots)
  │ └ runtimeOffline: capsule timing stop, stop/cancel entrance hiding
  └ exit(code) ──► Wait for stderr to drain → onRuntimeExited ────► Banner (reason + close)
                                                          └ Three failed reconnections: Error panel (reconnect) + same banner
                                 (main lane, terminationKind=unexpected)
                   Reconnect and start a new process ─► CLI cold recovery projection ─────► store: live, the capsule/line is displayed according to the CLI final state
```

- `unavailable` Send out immediately upon closure, exit code until process exit, stderr is collected, hence the reason for the independent event `onAgentRuntimeExited`, do not expand `unavailable`.
- One writer: The speech is still true. CLI Projection; The banner is the state of display in the window. `runtimeOffline` Directly by Subscription (%1)`status !== "live"` It's a birth, it doesn't form a second operating state.

## Behaviour

- Event:`IPixCodeAgentService.onAgentRuntimeExited` Loads `workspaceKey`,`exitCode`,`signal`, `cause`,`exitedAt`.`cause` By `@pixcode/shared/agent-crash-diagnostic` It's... `classifyAgentProcessExitCause` Finds that the same rule as stability telemetry; For now, there's only... `native_out_of_memory` (Windows `0xE0000008`).(b) Active termination of recycling, replacement, closure, etc., and mcp-status / Plugin swimway is not published.
- Banners: The bottom of the pane, which is the same location and style as the "Input without dialogue before restart".
  - `native_out_of_memory`"The back-office operation was abnormally out: the system was deficient and possibly other programs took over a large amount of memory. Running tasks and sub-agents have been interrupted."
  - Other: "The backstage runs with an abnormal exit. Running tasks and sub-agents have been interrupted."
  - When subscriptions to an error (both three reconnections fail), the error panel replaces the time line and its bottom area; The banners are hung below the wrong panel, still at the bottom of the pane, for reasons that do not disappear with the time line. Not at the top: The floating state capsule in the top right corner will cover the banner closing button. "Reconnection" only uses the buttons on the wrong panel, and the banners are no longer on the second.
  - User closes, switchs to another workspace or window unmounts and disappears; The same workspace is replaced with a new article when exits again abnormally.
- Capsule: `runtimeOffline` Time terminals (backstage Bash), workstreams, and intelligent partitions are all timed out before disconnecting, and single stop/ cancel buttons are hidden. Three types of lines of operation are implemented in runtime, and target implementation is no longer in place; The cancellation on the time line card. `runtimeReady` Hide, capsules are consistent with it. Reconnected by CLI The cold recovery projection decides whether it is still in operation, the last generation of sub-agent harvests. `lost`, enter the completed directory.
- (a) Telephone remote control: no such event on the remote service side and no banners; The capsules remain on time for the same subscription status.

## Authentication

- Desktop E2E(manual-review/pending):
  - ARE-01: SIGKILL app-server A general banner followed, automatically relapsing the process and the banner could be closed.
  - ARE-02: Set up a backstage with a reload, Bash, and keep killing the rebooting. app-server Until the window goes into the wrong state. Expects that the banners will remain, that the timescale of the Bash in the capsule will remain unchanged and that the cancellation button will disappear; The "reconnection" of the wrong panel after stopping interference is restored.
- Repeatable scene (Linux desktop development): Start the backstage acting CEO's command in the session, yes app-server Subprocess `kill -9`. Expectations: a general banner is emerging; The reconnected capsule no longer has the sub-agent in the directory `lost`; The next message is on the model to receive the interruption notice.
- Memory underwritten file: Windows exit code cannot be generated in Linux by real process, classification rules by `pnpm --filter @pixcode/desktop test:agent-crash-diagnostic` Coverage; The Windows previewer will run out of memory to submit when required.
