# Bash Background Parity Plan Superseded

This first version of the plan has been replaced by a new refactoring plan:

- `docs/superpowers/plans/2026-07-01-bash-background-refactor.md`

Final direction:

- Bash timeout auto-background is Bash's own execution path.
- Explicit `run_in_background: true` and timeout auto-background reuse existing background completion / notification / runtime command queue.
- The public execution contract only retains the existing `run`, `start`, `getBackgroundTask`, `cancelBackgroundTask` boundaries.
- There is no new manual background operation entrance, control tool, UI 2-second prompt or second set of wake/notification mechanism.
