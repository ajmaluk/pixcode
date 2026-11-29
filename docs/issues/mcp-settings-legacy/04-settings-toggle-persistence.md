# 04 — Setup Page MCP Unreliable endurance and display of switches

Status: needs-triage

## phenomena

1. The disk failed to write only warn, switch flipped. The interface display is disabled and the disk is still enabled.
2. Memory `enabledStates` has priority over disk value. The interface still shows the old state after other processes or manual configuration changes.
3. When editing an disabled server and saving it, writing is an old field `enable: false`No, it's not. `enabled: false`.

## Evidence

1. `packages/ui/src/store/mcpStore.ts:413`(`persist MCP enabled override failed` It's been updated since then. `enabledStates`).
2. `packages/ui/src/store/mcpStoreHelpers.ts:123`.
3. `packages/ui/src/settings/McpSettingsSection.tsx:1291`.

## Impact

Switches are not in line with the actual configuration, and the user thinks the server is still running, or vice versa.

## Direction of disposal (undetermined)

- Turns the switch when the writing drive is successful and alerts the user if it fails.
- Displays the status of the disk as the only data source.
- Unwrite while saving `enabled` field.

## Source

2026-10-26 Developments MCP The branch reviews revealed. Release of baselines `2a04205f08` Existence, not introduction of the branch; The branch is not repaired.
