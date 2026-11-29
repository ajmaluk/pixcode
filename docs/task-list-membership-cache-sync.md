# Task List Membership Cache Sync

## Background

After a user archives, unarchives, pins, unpins, or deletes a task, the sidebar or remote-control task list refreshes as a whole table. The reason is that these operations broadcast `workspace_task_list_changed`, but the UI has no unified local membership-change handling path, so on receiving the event it can only invalidate the query cache and re-request the list.

## Goals

- In the desktop `desktop-continuous` main path, archiving / unarchiving / pinning / unpinning / deleting a task does not trigger a full-table refresh.
- When mobile remote control `web-remote-replayable` receives a shared-host push, it continues to synchronize list membership from broadcast events, without bypassing the replayable task snapshot recovery boundary.
- Caches whose membership cannot be precisely determined from task meta alone, such as search results, may be marked stale but must not clear the visible list.
- tasks-index metadata not carried by sessions-index (currently including `unreadAt`, historical terminal state, manual title, and `cronAutomationId`) must be backfilled through a unified join, avoiding loss of the unread dot, status, title, or scheduled-task clock icon after switching list data sources.

## Approach

- When the service deletes a task, it explicitly broadcasts the `task_deleted` reason, avoiding the UI misjudging a deletion as an ordinary `task_meta_changed`.
- When the UI receives `task_archived` / `task_unarchived` / `task_pinned` / `task_unpinned` carrying `taskMeta`, it infers the old membership from the list containing that task in the current query cache, then uses the existing `applyTaskQueryCacheMutation` to move it to the target list.
- When the UI receives `task_deleted`, it removes the task from all query caches by `workspace + taskId` and synchronously cleans the workspace task list cache / optimistic meta.
- `workspace_task_list_changed` is handled by a single event-level coordinator shared by the global list and workspace rows; membership / delete broadcasts execute the query cache mutation only once, and later subscribers reuse the first refresh decision, avoiding an already-handled delete event being misjudged as a hidden-item deletion.
- Ordinary meta / status broadcasts do not participate in coordinator dedup; such writes are idempotent, and applying them repeatedly is safer than swallowing consecutive title, error-detail, or summary updates within 2 seconds.
- A delete event that hits the current visible query cache does not trigger a full-table refresh; hidden/paged items that do not hit the visible cache cannot have membership inferred from `taskId`, so the refresh fallback is retained to correct `total` / `hasMore`.
- Only when an event lacks the necessary task information, or a deleted item does not hit the visible cache, is the refresh fallback retained.
- `task_meta_changed` rolls the membership join cache to a new generation; after an existing session first gains `cronAutomationId`, the workspace, grouped, timeline, and pinned/archived lists must all see that identity in the same refresh round.
- tasks-index `deleted=1` is persistent negative membership. Membership reads must explicitly return the deleted task id set, and all sessions-index-derived lists must uniformly exclude them before kind determination; "not appearing in archivedIds" cannot be used to infer that a task is still an ordinary member.
- In addition to immediately removing the visible query cache, `task_deleted` must also roll the membership join cache to a new generation. That way, later live sessions-index upserts, App/CLI cold starts, and mobile replayable recovery will not resurrect the tombstoned task even if they see a CLI session that still exists.

## Delete Tombstone Boundary Rulings

| Boundary           | Ruling                                                                                                                                           | Pruning rationale                                                                                                                                           |
| ------------------ | ------------------------------------------------------------------------------------------------------------------------------------------------ | ----------------------------------------------------------------------------------------------------------------------------------------------------------- | -------------- | -------------------------------------------------------------- |
| Data ownership     | The CLI session store continues to own conversation content; tasks-index `deleted` owns task-list invisibility                                   | Deleting an archived task is not equivalent to physically erasing session storage, avoiding an expanded data-destruction scope                              |
| List surfaces      | regular, pinned, archived, timeline, workspace, and grouped all exclude deleted                                                                  | `deleted` is a negative guard before all list kinds, without per-kind duplicate implementations                                                             |
| Archive comparison | `archived=1, deleted=0` still shows only in the archive list                                                                                     | Prevents the fix from hiding normal archives as well                                                                                                        |
| Session type       | interactive, fork, and workflow parent share the same deleted guard; side chat/subagent/workflow child are still excluded by the task-type guard | Task type decides whether something can become a task; deleted decides whether it remains visible after becoming a task — the two dimensions are orthogonal |
| Client/delivery    | desktop continuous and mobile replayable converge on the same final membership                                                                   | Delivery only changes how facts arrive; it does not create a second deleted state                                                                           |
| Workspace          | Reads and events continue to use `workspaceIdentity?.trim()                                                                                      |                                                                                                                                                             | workspacePath` | Remote workspaces with the same path must not cross tombstones |

Confirmation trace: the user reported "conversations deleted after archiving all came back after restart" and confirmed a direct fix. The adopted approach retains CLI conversation content and adds a deleted membership field; no physical deletion is performed.

## Verification Points

- Local desktop archive/pin/delete should not make workspace rows or the global list re-pull as a whole table.
- After a remote end initiates a membership change, the desktop list should synchronize incrementally through events.
- After deleting an archived task, the archive list should immediately remove the target item without restoring it to the ordinary list.
- After an App/CLI restart or mobile replayable recovery, a deleted task must not appear in any task list even if it still exists in the CLI session store; an ordinary archived task in the same scope still stays in the archive list.
- When tasks-index has persisted `cronAutomationId` but the sessions-index summary lacks that field, each list should still show the clock icon to the left of the time.
