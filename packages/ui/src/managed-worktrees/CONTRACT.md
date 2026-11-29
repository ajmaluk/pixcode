# managed-worktree-ui

The renderer component and hook of the managed worktree, see `docs/git/worktree.md` §3 for specifications. Managing pop-ups is in the `project-sidebar` module.

- `WorktreeToggle` / `WorktreeBranchPicker`: The worktree checkbox and branch selection in the composer header of the new task. The status is stored in the draft field (`draftWorktree`) of the session store. Each time a new draft is created, it is reset to closed; branch selection only records the starting point and does not switch the main directory.
- `useManagedWorktreeCreations` / `useManagedWorktreeSettlements`: Fixed mirroring the creation records and end events pushed by the local Host from the base services, and will not switch services with the remote workspace. The record is only in the Host memory and is the only data source in the creation phase; no subscription is required when the base does not provide the worktree capability.
- `ManagedWorktreeCreationView`: User messages and progress cards after sending and before session creation, as well as retrying on failure / not using worktree / giving up. After successful creation, the session store's `worktreeHandoff` will cover the session until content appears in the session timeline or a subscription error occurs.
- `WorktreeCreatedMarker`: The "created worktree" item in the session history (the timeline mark written by the CLI).
- `ForkDestinationMenu` + `ForkDestinationContext`: two-item menu for forked assistant row; when the parent task is in the worktree, the first item is "Fork in the current worktree". `SessionPane` provides the context value after memo.
- `useTaskWorktreePlacement`: cwd, worktree root and availability of the session, read-only Host tasks-index task metadata (`useIndexedTaskMeta` of `useWorkspaceActiveTaskState.ts`, the same data source as the session header), not read renderer task list cache.
- Type dependencies on the service layer only go through `contract.ts`.
