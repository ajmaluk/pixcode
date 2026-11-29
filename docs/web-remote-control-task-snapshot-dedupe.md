# Web Remote Control Task Snapshot In-Flight Dedupe

## Background

When mobile remote control restores the first screen, multiple UI hooks concurrently call `pixcodeTaskService.getTaskSnapshot(...)`.
In large task scenarios, this makes the host return multiple oversized snapshots consecutively and repeatedly send large packets through the relay.

## Change

In `packages/ui/src/hooks/usePixCodeTaskService.ts`, add concurrent dedupe for `getTaskSnapshot`:

- Dimension: `workspacePath + workspaceIdentity + taskId + messageLimit + byteBudget + toolLimit + clientMode`
- Behavior: concurrent requests with the same key reuse the same Promise and initiate only one RPC
- Lifecycle: immediately clean up from the in-flight map after the request completes

`clientMode` must participate in the key. Desktop `desktop-continuous` and mobile `web-remote-replayable` have different snapshot restoration semantics: the mobile side may carry runtime state restoration, active prompt concatenation, replayable command state, and byte budgets; the desktop side retains the full continuous old semantics. When old calls do not pass `clientMode`, they are handled as `desktop-continuous`.

## Effect

- Reduces duplicate `getTaskSnapshot` RPCs at the same moment
- Directly reduces repeated large message sending by the remote control relay
- Keeps the existing interface unchanged and transparent to callers
