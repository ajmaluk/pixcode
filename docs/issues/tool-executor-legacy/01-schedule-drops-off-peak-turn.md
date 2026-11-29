# 01 — Dropped on schedule execution tool `offPeakTurn`, the active wheel's handler check failed.

Status: needs-triage

## phenomena (code reading)

- `executeToolSchedule` Reassembly options for each parallel group. Only passed. automationTurn, automationId, signal, traceContext, subagentModelOverride, model, toolSearch(and new) responseId♪ No message ♪ `offPeakTurn`.
- The same document `executeToolBatch` It's been spread out in groups. `offPeakTurn`. The main loop is the movement path, so in handler `assertNotOffPeakTurn` Always read during free time `undefined`.

## Evidence

- `apps/pixcode-cli/packages/core/src/tool/executor/batch-runner.ts`:`executeToolSchedule` Rotation `executeBatch` .
- `apps/pixcode-cli/packages/core/src/tool/handlers/off-peak.ts`:`assertNotOffPeakTurn`; Caller `OffPeakCreate`,`Workflow`.
- HEAD `843cd99740` and `origin/staging` The same missing item. This is the code reading conclusion, which has not been reproduced.

## Impact

The provider side is already running the wheel hidden while busy `OffPeakCreate` And so, the tools, here's just the second check. Models can recreate idle-time tasks when you guess a toolname is called directly.

## Direction

Yes. `executeToolSchedule` to fill in the option `offPeakTurn`, plus a regression test to walk the movement path.

## Source

2026-10-30 Development MCP Branch evaluation B2 (executor later than decomposition) found that the branch was not introduced; The branch is not repaired.
