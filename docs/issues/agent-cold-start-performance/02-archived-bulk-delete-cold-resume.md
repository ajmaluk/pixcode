# Archive page delete all of each of them is returned to cold session

Status: needs-triage

## phenomena

Sets the archive management to remove 25 archive jobs for approximately 50-75 seconds.

## Evidence

E2E TSL39 Runtime log: `window-controller.mutateTask` Call by article, 1.5-10 seconds each. Angent log is complete once before every strip is deleted `bootstrap.app.startup`(7 plugins, connections) MCP), delete and then close.

## Gene.

- `useArchiveManagement` Call by task string `mutateProjectTask({ kind: "delete" })`.
- Host `deleteSession` The order is deleted; v4-gateway Execute first for unmounted session `ensureColdReadyPublisher` Cold recovery, then by CLI Write a permanent deletion of facts.
- Host has another batch interface `deleteArchivedTasks` But it's going on a piece-by-article basis. `deleteSession` It takes the same time.

## Processed

TSL39 deletes are completed waiting to be relaxed to 120 seconds to verify behavior according to the current real time-consuming behaviour.

## To be decided

`deleteSession` Whether unloaded sessions can be restored without coldness, writing for permanent deletion of facts. It's gonna change. CLI The semantic of the command needs to be updated first.
