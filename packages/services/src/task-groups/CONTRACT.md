# Task grouping

The control host exclusively writes to the cross-workspace grouping organization state and reuses the old grouping table of tasks-index.
CLI and remote project services do not accept Group. Structure reading has no side effects and the task content comes from the existing Host tree.

move is a single-node relative position command: the source and target anchors are rechecked in the transaction and do not cover the entire database with a visible snapshot.
All references are isolated by canonical workspace identity and taskId, and the service verifies the Host identity and task facts.
When the remote end goes offline, members will not be deleted and connections will not be established through group services. Canceling a group retains all tasks and member order.

admit only registers the first occurrence or the first system type mark; the independent addition table records whether receipt has been sorted and created by the user,
Prevent repeated flushing of overlays from manual removal or late creation of backpack overlays for subsequent collation. Enrollment status does not copy session facts.
Broadcast after all writes are committed state:task-groups; Failure is not broadcast, the client inherits the accepted structure and refreshes it.

Spec: docs/ui/task-grouped-view.md. Desktop continuous and mobile replayable reuse the same organization owner.
