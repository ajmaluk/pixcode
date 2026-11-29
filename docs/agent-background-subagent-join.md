# Background Agent Join Historical Note

This document records the old temporary approach from 2026-06: reconverging background subagents into behavior that "waits and joins within the current main turn".

That approach has been deprecated and is no longer an implementation goal. The new execution plan is in:

- `apps/pixcode-cli/docs/design/v2/tool/07-subagent-background-plan.md`

## Reasons for Deprecation

- The current goal is not to make the main turn wait for a background subagent to complete before ending, but to allow the main turn to end normally first.
- After a background local_agent completes, it should automatically wake the main agent through `<task-notification>` to continue processing the result.
- The old approach explicitly excluded idle wake, opposite to the current goal.
- Continuing the old approach would mask real lifecycle problems such as fake running / fake notified.

## Current Constraints

- The `Agent` / profile-backed subagent system continues to be reused.
- If fixing within the existing system requires patching everywhere or maintaining multiple state machines, upgrading to a complete refactor is allowed; but the trigger reason, replacement boundaries, and regression tests must first be written clearly.
- No manual background agent management entry is added.
- No automatic submission.
