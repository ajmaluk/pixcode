# Goal Session Fork State

## Background

Forking a goal session is not a pure transcript copy. A running goal is jointly expressed by four kinds of persistent state:

- `session_target`: the target itself, its state, budget, and accumulated statistics.
- model-only `goal-continuation` user message: the boundary input that lets the model continue the next goal round.
- assistant message: the visible output of each goal round.
- `target_completion_verification` session entry: the verifier lifecycle, iteration, anchor assistant, and verification result.

If a fork only copies messages and then calls `setTarget` again, the child gets a new `targetId` and an empty verifier timeline. After the UI filters out the model-only continuations, it treats multiple assistant messages as the same goal iteration, and the history projection then merges them into a single assistant message.

## Semantics

- Forking a goal session must copy the goal state from before the fork point, rather than creating a new empty goal.
- The child's target identity must align with the copied continuation/verifier metadata.
- Only verifier entries whose anchor assistant has entered the child transcript are copied; verifier entries after the fork point must not enter the child.
- A copied verifier entry's `anchorAssistantMessageId` must be rewritten to the child message id.
- The child's goal completion state is derived from the copied verifier results: it is `complete` only when the latest copied verifier passed; otherwise the child must not be marked complete because the parent completed later.
- A fork does not copy the parent queue and does not automatically start a new model turn.

## Implementation constraints

- Fork state copying should happen in the agent core fork path, because that is where both the transcript cut and the parent-to-child message id map live.
- The bootstrap/protocol layer must not overwrite the child target with `setTarget` after the core fork; `setTarget` semantics create/replace a target and do not suit a fork state branch.
- Active goal run fields must not be copied to the child, so the child does not inherit the parent's running `activeInputId` / timer.
