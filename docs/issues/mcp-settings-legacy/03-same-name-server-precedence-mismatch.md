# 03 — Same name MCP priority, set pages and CLI On the contrary.

Status: needs-triage

## phenomena

- Sets the page: The workspace layer takes precedence over the user layer when the same name isserver.
- CLI: MCP Server found that the rule is that the user layer overwrites the project layer (replaced by name as a whole).
- Sets the entries on the page when you have the same name, which may not actually be the ones in the session.

## Evidence

- Settings Page: `packages/ui/src/store/mcpStoreHelpers.ts:167-171`(`getServerPriority`).
- CLI Launch path:`apps/pixcode-cli/packages/adapters/src/config/config-factory.ts` It's... `resolveEffectiveMcpServers`, the note states "user config shadows project config".
- CLI Dynamic load path: `apps/pixcode-cli/packages/adapters/src/mcp/config-loader.ts`, also the project first, user after.

## Impact

An entry that the user sees and changes on the settings page may not be an entry that the session actually connects to.

## Direction of disposal (undetermined)

First set a global rule, then set the page and CLI (c) Share this rule (which can be placed in the pure function of the shared package).

## Source

2026-10-26 Developments MCP The branch reviews revealed. Release of baselines `2a04205f08` Existence, not introduction of the branch; The branch is not repaired.
