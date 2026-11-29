# 02 — MCP The list of scope Budges does not appear when running, which is not consistent with spec

Status: needs-triage

## phenomena

- spec request MCP Server row displays User / Workspace scope badge.
- Run-time MCP The list's passed. `hideMetadata` Budge doesn't render.
- The existing single test only examined the source text, so no such difference was observed.

## Evidence

- spec:`docs/settings-mcp-list.md:3-8`.
- Hide: `packages/ui/src/settings/McpSettingsSection.tsx:1518`,`packages/ui/src/settings/McpServerList.tsx:125`.
- Single measure:`packages/ui/test/settingsMcpScopeBadge.test.ts`(source text assertion, not rendering assertion).
- jsdom probe: User and Workspace The line on both views is empty.

## Impact

The user can't see which layer of configuration the server came from.

## Direction of disposal (undetermined)

Select one: press spec to display the batge and replay the test; Or update spec, write. MCP list does not show Budge.

## Source

2026-10-26 Developments MCP The branch reviews revealed. Release of baselines `2a04205f08` Existence, not introduction of the branch; The branch is not repaired.
