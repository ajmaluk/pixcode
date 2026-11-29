# Runtime Refactor

## background

`packages/core/src/runtime.ts` has taken on various responsibilities such as session configuration, context initialization, model request, tool loop, compact, rewind, event persistence and background tasks. When the file size is too large, it is difficult for the agent to locate the modification boundary and determine whether the side effects are concentrated on the correct adapter or service layer.

## Target

- Public exports of `./runtime.js` remain stable, callers continue to use `AgentRuntime` with existing public types.
- `AgentRuntime` only retains construction, public API types and prototype method installation, and does not continue to carry all implementation details.
- The runtime is internally split into `context`, `model`, `turn`, `tools`, `compact`, `rewind`, `persistence`, `background` and pure helper modules according to high cohesion capabilities.
- Modules are scheduled only through explicit runtime internal contracts and do not rely on file order or implicit global state.
- The default limit of new or reconstructed files is no more than 400 lines; if it is found that the threshold is exceeded, it must continue to be split or leave clear instructions for subsequent splits in the same change.

## Interface Contract

The public contract is still provided by `packages/core/src/runtime.ts`:

- `AgentRuntime`
- `AgentRuntimeConfig`
- `AgentRuntimeDeps`
- turn, resume, permission, checkpoint related public result types
- `RuntimeFactory`

Internal contracts converge to `AgentRuntimeInternal`, which is only used within `packages/core/src/runtime/*` and is used to describe runtime status fields and private collaboration methods. External packages must not import runtime internal modules.

## Errors and Side Effects

- model, file, subprocess,MCP,artifact,session store Waiting for external I/O Still have to pass the existing port/adapter Enter.
- Error types, event payloads, trace propagation, permission broker behavior and session persistence semantics are not changed during the splitting process.
- Failure paths such as turn cancellation, model context exceeded, compact retry, rewind restore, etc. must maintain original event and log observability.

## Test coverage

- Existing runtime tests continue to be overridden as behavioral regressions.
- Add runtime module boundary test to ensure `runtime.ts` no longer expands back into a giant implementation file.
- Run `npm run lint` and `npm test` before completing the changes; if there are unattributed changes in the warehouse that cause failure, the failure points and risks need to be recorded.
