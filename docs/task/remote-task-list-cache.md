# Remote Task List Cache

## Background

The global pinned and timeline view needs to display both local workspace and remote workspace tasks. When a remote workspace connection is successful, the active services of the current window may point to a remote; If the global list is directly reused for the current `useServices()`, the local list will be influenced by the context of the remote service, and there will be a problem with local timeline emptied or cache miswritten fields.

## Current link

- \_Other Organiser `useGlobalTaskList` Read, use internally `useBaseWorkspaceServices()`, and only receive `useLocalWorkspaceScopes()` Returning local workspace scope.
- Remote pinned use `remotePinnedTaskStore`, Facetimeline `remoteTimelineTaskStore`Both. `workspaceIdentity?.trim() || workspacePath` Generate workspace key.
- When a remote workspace connection or reconnecting is successful, the root layer pre-empts the front-screen data for pinned and timeline, respectively.
- When the timeline view clicks show more, the local and remote timeline reading length increases by 10 steps, e.g. 10, 20, 30; Do not read the full amount at once.
- This type of task will simultaneously maintain remote pinned and timeline two storees to avoid maintaining old member relationships in each of the global lists.

## Constraints

- Remote workspace job query must be passed `workspaceIdentity`You can't just do it. `workspacePath` Do quarantine.
- UI layers do not call directly repo; All jobs continue to read and write through the corresponding workspace `pixcodeTaskService`.
- Remote additional reading failure records only warn and store error, without blocking workspace recovery.
