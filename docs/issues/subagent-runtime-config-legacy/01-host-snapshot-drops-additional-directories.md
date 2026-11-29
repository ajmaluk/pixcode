# 01 — Host subagent snapshot does not contain anent under an additional directory

Status: needs-triage

## phenomena

- Desktop local session with host 's subagent snapshot, read only `<workspace>/.pixcode/agents`.
- CLI Self-scan (tele-, Web, independent) CLI.............. `additionalDirectories` Down angent.
- The same configuration. The desktop local session is missing angent in the additional directory.

## Evidence

- Host:`packages/services/src/subagents/subagentRuntimeConfig.ts:200`.
- CLI Scan: `apps/pixcode-cli/packages/bootstrap/src/subagents.ts:60`.

## Impact

Custom subagent, which the user places in the attached directory, is not available in the desktop local session.

## Direction of disposal (undetermined)

HostScanning additional catalogues by session; Or change from subagent CLI Together, when listening.

## Source

2026-10-26 Developments MCP The branch reviews revealed. Release of baselines `2a04205f08` Existence, not introduction of the branch; The branch is not repaired.
