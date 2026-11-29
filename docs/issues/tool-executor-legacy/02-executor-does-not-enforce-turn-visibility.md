# 02 – The operator does not check the visibility of the current wheel tool, and the hidden tool name from the model will still be executed

Status: needs-triage

## phenomena (code reading)

- The list of tools for this round is filtered only at the provider border: `getTurnTools` Get rid of the wheel. `toolDisallowlist`, tools for automatic change of task wheel, etc.; `getTools(model)` Remove the tools that the current model does not provide.
- Executor press registry search tool to stop checking these rules. The model calls for routine execution when a tool not provided for in the current cycle but still in registry is called by history or guess. Only for App, not for models. MCP Tools are the same.

## Evidence

- `apps/pixcode-cli/packages/core/src/runtime/methods/turn-tool-visibility.ts`: This round of filters only works on the list of requested tools.
- `apps/pixcode-cli/packages/core/src/tool/executor/call-runner.ts`: press registry (and late resolution) for entry, no visual check.
- These are the code reading conclusions, which have not yet been reproduced; HEAD `843cd99740` Already.

## Impact

When the model calls the hidden tool of the current round, the execution result is not consistent with the "tool does not exist". Whether an enforcer and an inspection are required and product confirmation is required.

## Source

2026-10-30 Development MCP The branch review B2 found that the branch was not introduced; The branch is not repaired.
