# 06 — Start path to use backup as plugin root during installation service

Status: needs-triage

## phenomena

- When the plugin installation service is active (writer still alive) to start a session, the path-starter plugin found will read the backup directory and use it as the plugin root (e. g. `PIXCODE_PLUGIN_ROOT` Point `.inflight.backup`).
- Dynamics MCP The loader does not publish this plugin in the same state. The conclusions of the two paths are different.

## Evidence

- Launch path: `apps/pixcode-cli/packages/adapters/src/plugins/marketplace.ts:754`,`:782` Call `recoverAtomicTargetSync`(`apps/pixcode-cli/packages/adapters/src/plugins/atomic-directory.ts:177`). The release of the baseline note indicates that this is an intentional "reading of the submitted generation".
- spec:`docs/mcp-async-tool-catalog-cache.md:31` Requires that "recovered sources can be identified from the backup in the transaction, but not release the backup execution path".
- Segregation HOME Probe: Start path received `PIXCODE_PLUGIN_ROOT=.inflight.backup`, dynamic loader gets empty results.

## Impact

Installing an ongoing session, with plugins running in the backup directory; When the transaction is submitted, the backup is deleted and the execution path may expire (inference, not repeated).

## Direction of disposal (undetermined)

Sets the rules together when the plugins are loaded with an insularity. The restoration will affect both skills and hooks.

## Source

2026-10-26 Developments MCP The branch reviews revealed. Release of baselines `2a04205f08` Existence, not introduction of the branch; The branch is not repaired.
