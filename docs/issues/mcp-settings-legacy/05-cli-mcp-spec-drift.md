# 05 — CLI MCP Spec does not match the code

Status: needs-triage

## phenomena

1. spec written to the same name `mcp.servers` Merged deep in order of origin, project available `enabled: false` Disable inherited sserver. The code is replaced by the whole item of the name and the user layer overwrites the project layer; Project Only `{ enabled: false }` Time is missing `type`, entry verification failed to be discarded.
2. Spec Write `/mcp disconnect` Will remove the server tool from the subsequent session. The code breaks open only when running in the current app, and does not drop the disc.

## Evidence

1. `apps/pixcode-cli/docs/design/v2/mcp.md:152`; I'll see you in code. `apps/pixcode-cli/packages/adapters/src/config/config-factory.ts` It's... `resolveEffectiveMcpServers`. Segregation HOME Probator: user has full foo, project only `{enabled:false}` • The entry is discarded and the foo is still enabled; Project Write Full Entries Plus `enabled:false` user wins, foo still enabled.
2. `apps/pixcode-cli/docs/design/v2/mcp.md:256`; I'll see you in code. `apps/pixcode-cli/packages/adapters/src/mcp/index.ts` It's... `disconnectServer`.

## Impact

Users configured by spec cannot disable inherited server.

## Direction of disposal (undetermined)

Updates the spec by actual behaviour, or by spec. and [03](./03-same-name-server-precedence-mismatch.md) Decide together.

## Source

2026-10-26 Developments MCP The branch reviews revealed. Release of baselines `2a04205f08` Existence, not introduction of the branch; The branch is not repaired.
