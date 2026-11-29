# Pinned Task Local Workspace Scope

## Background

Pinned \_Other Organiser `workspaceTabs` query. This link is fine under the start-up path of Workspace tabs, then render sidebar, but if follow-up support lasts back to a task view, e.g. direct access pinned/timeline View, UI tabs may not have been created yet, and pinned queries will lack workspace scope.

At the same time, the remote workspace is not in place `remoteSessionId` Could not close temporary folder:%sOtherwise, a follow-up service analysis may fall into local servicees, leading to a read-through with remote and local tasks on the path.

## Current Policy

- `workspaceTabs` Still the UI status of the current window that has opened the workspace.
- Use Pinned Query `useLocalWorkspaceScopes` Get a query scope.
- Pinned only uses the local workspace tabs query that the current window has already opened.
- There is no local workspace tab without reading in the background `lastWorkspaceSession`, query scope is empty.
- Remote workspace does not participate in this fallback page; Remote pinned query needs to be followed by a remote session after which the corresponding remote service link is created.

## Boundary

This adjustment changes only the local scope source of the pinned task query, and does not change whether the app restores the real workspace tabs at startup. In the future, if you add a remote pinned view to resume, you need to access the remote query scope separately after a remote session ready, not through the local scope loop.
