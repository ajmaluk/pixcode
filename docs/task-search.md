# Task Search

Below "New Task" in the sidebar, a "Search" entry is provided, with shortcut `Cmd/Ctrl+K`. The entry opens the unified Command Center; with empty search it displays current task recent changes, recent tasks, and grouped commands, and after entering keywords it matches active tasks and files of currently open workspaces by command, task body, and file.

Search data is still obtained through `pixcodeTaskService.listTaskList` corresponding to each workspace scope: local workspaces go through the Local Host shared by this window and are queried in isolation by workspaceKey; remote workspaces query the Remote Host to which the corresponding remote session belongs.
A workspace scope does not represent an independent Host process. The UI does not directly read session JSON, avoiding bypassing desktop / web remote service boundaries.

To support body search, the task sqlite index adds a `searchable_text` field. When saving a task, message body text is synchronized; old sessions are backfilled from session snapshots in schema migration 3. The body index retains at most 200000 characters, avoiding long sessions infinitely enlarging `tasks-index.sqlite`.

A result row shows the open workspace tab label when one exists. Otherwise the workspace directory leaf is used. Tasks without a project run in a Host-generated `draft-<uuid>` conversation workspace; those rows show the localized Tasks label instead of the internal directory name.
