# 06 · Conversation

## Create and restore

Normal `--prompt` creates new sessions by default. Successful JSON output contains the `sessionId`; save it and pass it back explicitly on restore:

```sh
pixcode --prompt "Continue checking the file in the previous step" --resume sess_example --cwd /absolute/path/to/task --mode yolo --json
```

Keep the same data directory and effective working directory. `--continue`/`-c` selects the most recent session in the current directory, and is mutually exclusive with `--resume`; concurrent tasks should not rely on "recent" to correlate results.

```text
First prompt → new session → save sessionId and running record
Subsequent prompt + resume → load history → new turn → save this running record
```

Restoration does not mean that the state of workspace files, external services, and plug-ins automatically returns to a historical moment. When accurate reproduction is needed, warehouse submissions, file snapshots, and task environments are saved separately. `traceId` and `turnId` should be recorded as they are for each output. Do not assume that all identifiers remain unchanged after cross-process recovery.

## Goals and Workflow

`--target "objective"` is mutually exclusive with `--prompt`; when an existing target must be replaced, explicitly use `--target-replace`. It is not an equivalent shorthand for "executing a normal prompt once". Evaluations typically use standard prompts; when continuously driving objectives or workflows, configure independent termination conditions and persist their events.

The workflow modes of the current source code are `disabled`, `onDemand`, `alwaysOn`, and the default is disabled. Different modes will change the visible tools and running processes of the model, so do not mix them in a set of comparison experiments.

## Persistence and usage

The default CLI session database is located at `~/.pixcode/cli/db/db.sqlite` and can be redirected via configuration or environment variables. The database structure is an implementation detail; don't treat the SQL table structure in the old manual as a stable API, and don't directly delete or modify rows to "reset the task".

Use a read-only connection when you need to analyze the database; back up an active SQLite database using the SQLite backup API, or stop the relevant process first and process the WAL file. Copying only the master file may miss records that have not yet been checkpointed.

`usage` in JSON reflects the usage statistics provided by this output. Different providers may report cache and inference tokens differently, and missing values ​​are not equal to zero. Do not use this result to extrapolate entire sessions, background tasks, or account billing.

TUI's slash command is different from headless distribution. Use `--resume` to automatically switch sessions, and use [configuration file](03-config.md) for models. Do not insert all slash commands in TUI into `--prompt` by default and they will be executed.
