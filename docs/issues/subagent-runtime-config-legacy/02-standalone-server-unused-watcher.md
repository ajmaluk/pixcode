# 02 — Host built unreadable watcher in Server / Web mode

Status: needs-triage

## phenomena

- `standalone-server` In mode, Host pulls up CLI It's still going to happen. `prepareRuntimeState`, create subagent listening.
- This is when workspace capability is a remote form. CLI No host snapshot, no consumers on this bug.

## Evidence

- Skipping only `desktop-attached-remote`:`packages/services/src/node.ts:2337`.
- Server Host `standalone-server`:`packages/services/src/node.ts:3242`.
- CLI Read Hostshot: `packages/services/src/pixcode-agent/pixcodeAgentService.ts:2510-2515`(Remote opinion is false).
- Remote effect prefix: `packages/shared/src/remote-workspace-identity.ts:25`.

## Impact

Server / Web mode accounts for most of the listening resources and full reading on start-up.(`standalone-server` The lower identity must be in a remote form. It's extrapolation, needs confirmation.)

## Direction of disposal (undetermined)

`prepareRuntimeState` and `subagentRuntimeConfigEnabled` With the same decision.

## Source

2026-10-26 Developments MCP The branch reviews revealed. Release of baselines `2a04205f08` Existence, not introduction of the branch; The branch is not repaired.
