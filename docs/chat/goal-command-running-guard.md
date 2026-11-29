# Goal Command while running (current facts)

`/goal` uses the V4 `sendGoalCommand`. It preserves the original command text visible to the user and also updates goal state inside the CLI; the UI no longer bypasses input admission to call the legacy `session/goal` directly.

## Rulings

- When the session is ready, `sendGoalCommand` can execute immediately.
- When an active turn exists, the command enters the CLI runtime queue under its own `sendGoalCommand` identity; it is not rejected, does not jump the queue, and does not interrupt the current turn.
- With a held queue, it follows `inputRouting.mode = choice`: the user explicitly chooses to keep or clear the existing queue before sending.
- The command executes only when the CLI judges it consumable; the UI does not infer readiness from the end of an assistant line, a verification marker, or a local timer.
- Goal pause/resume, the stop barrier, and automatic continuation are all ruled by the CLI reducer/command handler.

```text
/goal input
  -> sendGoalCommand
  -> active turn?
       ├─ no  -> execute now
       └─ yes -> enqueue as goal command
  -> authoritative queue/goal projection
  -> desktop and mobile converge
```

Current implementation entry point: `apps/pixcode-cli/packages/bootstrap/src/pixcode-protocol-v4/commands/handlers/goal-compact.ts`.
