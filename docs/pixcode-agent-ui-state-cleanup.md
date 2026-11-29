# PixCode Agent UI State Consolidation Record

## Goal

The UI layer only retains view state and necessary short-term optimistic state, while the real session/runtime state is held by PixCode Agent and the PixCode Protocol V4 projection. New changes must not expand around old protocol naming.

## Current Consolidation

- The old `workspaceInitByProvider` has been consolidated into a single `workspaceInit`.
- `setWorkspaceInitState` / `setWorkspaceInitAttempts` no longer receive a provider parameter, and write semantics become workspace-level initialization state.
- `getWorkspaceProviderInitState` has been replaced with `getWorkspaceInitState`, avoiding the UI continuing to express multi-agent initialization state.
- The default workspace state uses a stable singleton reference, avoiding selectors that have not written a workspace bucket generating different snapshots on consecutive reads.
- `taskStatus` / `taskError` have been removed from the workspace root state. Draft state retains short-term `draftRuntime`, and the display state of existing tasks is uniformly derived from the active task runtime through `getWorkspaceDisplayedTaskState`.
- `availableModes` / `currentModeId` have been removed from the workspace root state. The UI derives mode state from `configOptions` through `getWorkspaceModeState`, and `setAvailableModes` / `setCurrentModeId` serve only as a `configOptions` patch compatibility layer for old entry points such as `mode_update`.

## Future Direction

- `configOptions` will continue to align with `PixCodeSessionSettingsState`, and the UI will no longer add independent mirror fields for model, mode, or thinking level.
- `queuedPromptsByTaskId` and replayable mirror state will later move to the PixCode session runtime / host command queue.
