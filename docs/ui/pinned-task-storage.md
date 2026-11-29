# Task List SQLite Storage And Cache

> ** Current status**: This description tasks-index SQLite caches the current boundary with the sidebar list; The text is still provided by V4 protocol.

Task top and archive no longer write to task meta.

> Note: This document has been described earlier `pinneds.json` / `archiveds.json` Programme. The current reality has been reduced to `tasks-index.sqlite` As a source of index truth, the following is updated as it is.

## Durable rules

- When the pin task:
  - Keep the file on. `{taskId}.json`
  - Update `~/.pixcode/v2/tasks-index.sqlite` The one that corresponds to the name of the name. `pinned` Status
- Unpin task:
  - Keep the file on. `{taskId}.json`
  - Update `~/.pixcode/v2/tasks-index.sqlite` The one that corresponds to the name of the name. `pinned` Status
- When the archive challenge:
  - Keep the file on. `{taskId}.json`
  - Update `~/.pixcode/v2/tasks-index.sqlite` The one that corresponds to the name of the name. `archived` Status
  - Synchronizes sqlite if you have previously been pin `pinned` Clear the situation.

## Read rules

- Global pin list from `listTaskList({ kind: "pinned", workspaceScopes })`
- Global timeline list from `listTaskList({ kind: "timeline", workspaceScopes })`
- Global arcchived list from `listTaskList({ kind: "archived", workspaceScopes })`
- Workspace list from `listWorkspaceTaskLists({ workspaceScopes })`
- All the above queries go together. `tasks-index.sqlite`
- Sqlite query semantics fixed to:
  - `pinned`:`pinned = 1 AND archived = 0`
  - `archived`:`archived = 1`
  - `timeline / workspace`:`pinned = 0 AND archived = 0`
- Pin status judgement no longer relies on the old local tab scan, Header / Sidebar is all uniform from sqlite list query
- Okay, let's go. `getTaskSessionFilePath(workspacePath, taskId)` Returned `{taskId}.json`
- It's history when you start the migration. `_pinned.json` / `_archived.json` Change your name directly. `{taskId}.json`

## Front Cache Rules

- Sidebar `pinned` The partition is not occupied by the block "getting jobs" when adding or switching workspaces: a cache of tasks is displayed directly and refreshed in the back; Workspace scope saves an existing scope job when it is added, only filters deleted scope jobs when the scope is deleted, and prohibits the release of sky frames because of global query key; Only when there is no task to show is the entire partition temporarily hidden and the query is completed before the result appears.
- Pinned task row's hoover field provides a file tree entry to open the file tree of the workspace that belongs to the desk. Do not change the entrance to SQLite pin membership; Long-range task must match the same `workspaceIdentity` ................................................................................................. `remoteSessionId`, is forbidden to use the same `workspacePath` Serial to local workspace.
- query cache key consists of the following dimensions:
  - List type: `pinned / archived / timeline / workspace`
  - Sorting: `created / updated`
  - Search Words
  - Current number of visible bars (e. g. workspace task 5/10/15)
  - Current Querying `workspaceKey` Gather!
- `show more` Cache rules:
  - Workspace screen first screen displays 5 entries, and each click increases the visible limit of the current workspace only 5
  - Continue to display the previous snapshot when the new limit's case is not ready, without knowing the empty task line or switching to blocking
  - (a) Hide the entry after all tasks are visible; Workspace closes the page break back to 5, and there are already Caches that can be used again
- `workspace task` It's... `show more` Update current only `workspaceKey` ............................................................................................................
- Front-end update rules after task operation:
  - `rename / read / unread`\_Other Organiser: Direct watch of the current toolcache metadata, not whole bar is invalid
  - `pin / unpin / archive / unarchive`: First local watch affected queries, then back-office patches only for necessary folding queries
- Backstage patches are only used to fill the case where the boundary may change when the list is hidden, avoiding the whole sidebar being refreshed together

## Related Achievement

- Endurance: `packages/services/src/session/taskIndexRepo.ts`
- Service interface: `packages/services/src/session/pixcodeTaskService.ts`
- UI Global List: `packages/ui/src/hooks/useGlobalTaskList.ts`
- UI workspace grouping list: `packages/ui/src/hooks/useWorkspaceTaskLists.ts`
- Frontend query Cache: `packages/ui/src/store/taskQueryCacheStore.ts`
- query key / descriptor:`packages/ui/src/lib/taskQueryCache.ts`
- Sidebar penned: `packages/ui/src/WorkspacePinnedTasksSection.tsx`
- Sidebar timeline: `packages/ui/src/WorkspaceTimelineTasksSection.tsx`
- Sidebar arcived: `packages/ui/src/WorkspaceArchivedTasksFlatSection.tsx`
- Workspace group section: `packages/ui/src/WorkspaceSidebarItem.tsx`
- Header More menus: `packages/ui/src/WorkspaceHeaderSections.tsx`
