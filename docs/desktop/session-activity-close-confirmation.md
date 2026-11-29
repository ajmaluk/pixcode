# Session activity quit confirmation

## Scope

The single-window desktop keeps the existing native quit confirmation, defaulting to cancel. Before a real quit, if the production backend environment has active sessions, the user is prompted first and the existing quit-cleanup barrier is entered only after confirmation; cancellation does not stop tasks and does not retain an explicit tray quit marker. Windows/Linux close-to-tray and macOS window-close hiding still keep running and do not become quits; worktree creation protection is unchanged. Wiki is not restored.

Each session counts at most once, under the condition that `phase` is `prewarming`/`running`, `hasBackgroundWork` is true, or `hasCompactWork` is true. Background subagents, background Bash, and workflows follow the session's background-work summary; independent compact is derived from `activeWorks`. Pending interactions, pending commands, or other activeWorks alone add no protection. Independent terminals, paused queues, and future automatic tasks do not participate.

## State and lifecycle

The CLI is the running-facts owner. The Host reuses the task-index syncer's existing sessions-index subscription, builds no separate tracker, and does not infer from RPC returns, whether a page is open, or whether a process is alive. After a complete snapshot/delta is applied, a deduplicated activity count is published; same-generation recovery retains the most recent known contribution, and a new runtime generation does not carry over the old summary before its new snapshot. CLI unavailable, service dispose, and Host exit each revoke the corresponding contribution, and old subscription messages cannot revive it. Reporting occurs only when the count changes.

```text
desktop input / phone shared-host input -> the same CLI owner -> sessions-index
  -> the existing Host syncer -> AgentRunningTaskCountChanged -> Main -> confirmAppQuit
```

This wiring connects v4 sessions executed by the local Window Host; tasks on independent SSH/WSL/Docker Sources do not stop because the local app quits, and forwarding their quit counts is outside this wiring's scope. Existing activity-count consumers such as the update window and sign-out read the same result; their confirmation and restart entries are not redesigned.

## Acceptance

- SAC01: quitting during foreground running shows the confirmation; after cancellation the window and tasks survive; after completion the activity count returns to zero.
- SAC02: the parent turn has ended while background Bash/subagents/workflows still run — still one active session; zero after the background work ends.
- SAC03: an independent compact starting/ending under a terminal phase moves the activity count 0→1→0; other activeWorks are not counted.
- SAC04: snapshot/delta/remove, same-generation recovery, CLI exit/generation change, old frames, and dispose neither miss counts, double-count, nor revive.
- SAC05: queued input or blocked interaction alone adds no activity count; a legacy CLI missing the compact field still parses.

CLI projection is regressed by the existing bootstrap tests; desktop acceptance candidates and run status are in the conversation case catalog/matrix. Platforms, phones, or remotes not actually run cannot be declared covered on this basis.
