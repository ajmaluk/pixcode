# 01 — Workspace page, which is loaded while setting pages to mount, has been reset to User

Status: needs-triage

## phenomena

- Set Plugin Area and Pages MCP Area sharing `PluginsSection`. If entered in workspace while mount `initialScopeKey` Underground effect will immediately change the scope back. `"user"` And pops out the "target workspace not available" hint.
- Reason: Workspace list is loaded on foot, when first rendered `workspaceTabs` As empty, effect determines that the selected workspace does not exist.

## Evidence

- effect: `packages/ui/src/settings/PluginsSection.tsx:1099-1113`.
- Initial value: `packages/ui/src/settings/PluginsSection.tsx:1005`.
- Plugin In `initialScopeKey`:`packages/ui/src/SettingsPage.tsx:2104`; MCP The area is not transmitted. `:2118`♪ So ♪ MCP Every time the zone enters, it's User.
- jsdom probe (separation) HOME Rendering reality `PluginsSection(mode="mcp")`: load workspace scope when mounted, both after first rendering and loading is completed `"user"`.

## Impact

- Plugin areas that return from the market and enter with a workspace scope may be erroneously cut back to User and hint unusable. Reconfirmation is required in the plugin area.
- If I ever let you... MCP The region defaults to the workspace of the current session, which must be repaired first.

## Direction of disposal (undetermined)

The background determination is executed only after the workspace list has been loaded and not when the list is empty for the first rendering.

## Source

2026-10-26 Developments MCP The branch reviews revealed. Release of baselines `2a04205f08` Existence, not introduction of the branch; The branch is not repaired.
