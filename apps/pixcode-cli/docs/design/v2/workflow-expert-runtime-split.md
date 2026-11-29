# Expert Workflow Runtime Split

## Purpose

`packages/core/src/workflow/expert.ts` is the public entrance to expert workflow, but it cannot continue to carry all responsibilities.
This split only adjusts the internal module boundaries and does not change the workflow behavior, store contract, event payload, and graph record.
Shape, artifact path, or public export.

## Boundary

- `expert.ts` remains compatible with facade and continues to export `ExpertWorkflowRuntime`, `WorkflowRuntime`,
  `formatExpertWorkflowStatus`, `DEFAULT_EXPERT_WORKFLOW_STRATEGY` and
  `createExpertWorkflowDefinition`.
- Runtime public API is only responsible for command entry and runtime orchestration, and does not directly parse model JSON.
- Parser only normalizes model text into workflow contract data, without writing a store, sending events, or modifying snapshots.
- Prompt/formatter/report builder only generates text, does not read adapters, and does not write artifacts.
- Snapshot helper only does immutable state transformation; store writing and graph record/event emission are concentrated in the runtime service.
- Phase runner is only responsible for the status, artifact and session link of ordinary agent phases.
- Scheduled phase bridge is only responsible for connecting `WorkflowGraphScheduler` to agent runner/store and cannot modify the scheduler contract.
- Critic loop is only responsible for final critic verdict, node reopen and rerun decisions, and does not directly parse loose JSON.
- All asynchronous executions must continue to propagate `AbortSignal` and `TraceContext`.

## Invariants

- Built-in expert workflow phase sequence, default strategy, and artifact default path remain unchanged.
- `sessionLinks` is still derived from activities by `deriveWorkflowSessionLinks`.
- `graph_seeded`, `node_prompts_updated`, `reopen_node`, `update_status`, etc. graph record
  The payload remains compatible with older versions.
- `run_started`, `phase_started`, `workflow_session_linked`, `artifact_written`,
  `phase_completed`, `critic_*`, `run_completed`, `workflow_paused` and other workflow events maintain their original semantics.
- `startBackground` still returns a backgrounded run snapshot and uses the internal abort registry to manage subsequent cancellations.
- The parser must retain legacy/loose field compatibility, such as `node_name`, `reopen_proposals`,
  `collection_node_ids`, `nodePrompts`, fenced JSON.

## verify

- `pnpm --filter @pixcode/core test -- tests/expert-workflow.test.ts tests/workflow-lifecycle.test.ts`
- `pnpm --filter @pixcode/core typecheck`
- `npm run lint:count`
- `npm run lint`
- `npm test`
