# Subagent Timeout Policy

## Background

`Agent` / `Task` is the entry through which a parent runtime schedules subagents. PixCode previously set a fixed `600000ms` timeout for `Agent` at the tool layer; the current goal is to remove this fixed wall-clock limit and avoid long-running but still healthy subagents being prematurely judged as `tool_timeout` by the parent tool executor.

## Target Semantics

- `Agent` / `Task` does not set a fixed tool execution timeout.
- Foreground subagents end through the child runtime itself completing, failing, or being canceled.
- Cancellation signals such as the user stopping the parent turn, parent turn abort, and process exit still propagate to waiting `Agent` / `Task` calls.
- Child session setup, persist, resume, and `onSessionReady` waits all belong to the foreground call's cancelable, inactivity-detectable lifecycle; Ready is only the publication barrier for `SubagentSpawned`, not the installation boundary for abort/watchdog.
- Background subagent lifecycle continues to be managed by `SubagentPort` / runtime task registry and is not cleaned up through the tool executor's fixed timeout.

```text
register task -> child setup/persist/resume -> onSessionReady -> foreground/background race -> settle
      ^                    ^                       ^                       ^
      |                    |                       |                       |
      +------------- parent abort + inactivity watchdog -----------------+
```

- When parent abort or inactivity timeout is received in the pre-ready stage, the outer `Agent` / `Task` must fail promptly, clean up the unpublished runtime task, and not continue waiting for the child to actively call `onSessionReady`.
- After a foreground task converts to background, child tool mirror `background` provenance must read the runtime task registry's current state each time an event is emitted; it cannot reuse the boolean snapshot from child startup. Therefore foreground-stage events do not carry `background: true`, while late events after switching to background must carry `background: true`, allowing real terminal lifecycle projection to continue after the parent turn ends.

## Non-Goals

- Do not change timeout policies for ordinary tools such as Bash, WebFetch, Read, and Edit.
- Do not restore the `120000ms` foreground automatic-to-background logic.
- Do not change the temporary policy that `subagents.backgroundEnabled` is disabled by default.

## Implementation Constraints

- The tool executor must explicitly support `timeout: { kind: "none" }` and cannot let no-timeout tools fall back to the executor default timeout.
- The `Agent` / `Task` provider contract no longer exposes `timeoutMs`, avoiding the model or UI mistakenly believing subagents have a fixed 10-minute limit.
- No timeout cancels only the wall-clock timer; the parent `AbortSignal` must still be able to cancel waiting handlers.
- The subagent inactivity watchdog must start before child setup begins; ready wait and completion wait must jointly listen to the same task abort signal and retain the `ToolTimeout` reason produced by the watchdog.
