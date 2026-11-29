# Local Settings And SQLite Migrations

## Goal

PixCode needs a durable local state layer for project-scoped runtime choices, while keeping hand-authored config files declarative. The current users are project permission rulesets and project permission mode. Model selection and reasoning are intentionally not global local settings: configured defaults, App Recent, sparse Session Selection, and Active Model each have their own documented owner.

This layer also needs ordered SQLite migrations so users can safely jump versions without relying on ad hoc `create table if not exists` blocks.

## Storage Boundary

The table is named `local_setting` because it stores local mutable state, not source-controlled project config.

```sql
create table local_setting (
  scope text not null,
  scope_id text not null,
  namespace text not null,
  key text not null,
  value text not null,
  schema_version integer not null,
  time_created integer not null,
  time_updated integer not null,
  primary key(scope, scope_id, namespace, key)
);
```

Initial keys:

| Scope     | Scope ID   | Namespace    | Key       | Value                    |
| --------- | ---------- | ------------ | --------- | ------------------------ |
| `project` | project id | `permission` | `ruleset` | `PermissionRuleset` JSON |
| `project` | project id | `permission` | `mode`    | `{ "mode": "build" }`    |

The table is generic, but callers should not read or write arbitrary keys directly. Adapters expose typed methods, and each namespace/key pair gets runtime validation when it becomes part of public behavior.

Older builds may have written `user/default/model/reasoningLevel`. Current code ignores that row; it is not migrated into a Selection because doing so would turn an obsolete global preference into an explicit model option.

## Migration Ledger

SQLite migrations use a ledger table:

R3's `0024_session_database_identity` takes over what the Source Server once created directly
`pixcode_database_identity`. Agent and Source through `@pixcode/shared/sqlite-migrations`
Reuse frozen SQL and accounting primitives, keeping the checksum algorithm and error types of existing migrations.
Source only applies the independent additional table migration when the Agent has not started; subsequent Agent initialization completes its own
other versions. Both sequences are recorded once in the same `schema_migration`. Structural takeover retains existing
identity, no new generation is generated; generation selection, backup lineage, and recovery rules still belong to the Source merge plan.
Any SQL or accounting failure within the transaction will be rolled back; the history record will not be modified, and the success status will not be manually rewritten.

```sql
create table schema_migration (
  id text primary key,
  checksum text not null,
  app_version text,
  time_applied integer not null
);
```

Migration rules:

- Migrations are append-only and run in deterministic order.
- The CLI migration registry uses unique full IDs and unique four-digit numeric prefixes in increasing order. Registry tests enforce these rules before release.
- Each migration declares the CLI version that introduced it; future migrations use their own version while historical entries keep their original version. This is not the running desktop version.
- Each migration is wrapped in `begin immediate` / `commit` so concurrent CLI startups serialize schema writes.
- Applied migrations are checked by `id` and `checksum`. A checksum mismatch is a startup error because historical migration SQL must not be edited in place.
- Migration SQL must be idempotent where practical, because old databases can already contain tables created by pre-ledger builds.
- The ledger records a migration only after its SQL succeeds.

## Startup Migration Gate

SQLite schema migration is a startup gate. After config and database path resolution, but before runtime, provider, model, MCP, TUI, PixCode app-server, or session command logic is initialized, bootstrap must open the SQLite store and finish all pending migrations. Later layers receive a migrated store; they must not continue with an unverified schema.

Fast paths that do not need local state, such as `--help`, `--version`, and `doctor`, may skip the gate. Any path that reads or writes session, permission, local setting, input history, workflow, or PixCode app-server state must pass the gate first.

Startup behavior by entrypoint:

| Entrypoint                   | Migration timing                                            | Output behavior                                                                                                                                                         | Failure behavior                                                           |
| ---------------------------- | ----------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------- |
| prompt / non-interactive CLI | Before app construction and before model adapter creation.  | Normal CLI errors go to stderr; verbose mode may include cause/stack.                                                                                                   | Return exit code `1`; do not create runtime.                               |
| TUI                          | Before entering the full-screen TUI.                        | Avoid raw stderr while the TUI owns the screen. Pre-TUI status may use the controlled stderr path; failures are printed as ordinary CLI errors before entering the TUI. | Return exit code `1`; do not call `runTui`.                                |
| PixCode app-server             | Before `pixcode app-server --stdio` accepts protocol traffic. | Never write migration progress to stdout, because stdout is the protocol stream. Default to structured logs; failures may be summarized on stderr.                      | Return exit code `1`; do not establish the app-server protocol connection. |

The storage adapter still owns the actual SQLite transaction and checksum checks. Bootstrap owns the ordering: migration is a named, observable startup stage and blocks all later side effects.

Migration errors are structured around stable categories where possible:

- `open_failed`: SQLite file or parent directory could not be opened or created.
- `checksum_mismatch`: an applied migration checksum differs from the current migration SQL.
- `sql_failed`: migration SQL failed after the migration transaction began.

Errors preserve the original cause and include the database path plus migration id when known. CLI and PixCode app-server entrypoints format these errors at their boundary instead of calling `process.exit` from the adapter.

## Provider data migration (Todo109)

Keep staging's `0019_dwf_journal` and its historical checksum; append later
`0020_provider_model_selection`, executed within the same startup access control, will no longer be migrated when a session is restored.
It only adds JSON members: Session current selection, User/Assistant historical model source, model switching and
New structure for Subtask Part. Old members and old values ​​are retained, and historical execution identities are not reinterpreted according to the current account.
`session_input` Unrecorded models and modes will not be guessed; other tables will not be rewritten due to this conversion.

```text
Old library → Start migration/transaction → New field Reader → Display/execution boundary
        The old value is retained as it is. Missing configurations can be reselected, and the content is still readable.
Roll back and write to the old format → Upgrade again → Accounted migration will not be re-run, and the values ​​will not be read from the old fields one by one.
```

Use independent members for storage to avoid conflicts between old and new names: the model is switched to `fromModelSelection` /
`toModelSelection`, Subtask is `modelSelection`. adapter unpacks them into existing Ports
logical fields, Core does not read old fields. Keep only necessary writes for content readability frozen for old readers: new
The `model` object of User and the `toModel` object of model switching; updating existing records retains their original values.
Do not persist double-write configuration. Fork/copy is used by the adapter to copy the old snapshot according to the original record coordinates, and the business layer does not interpret the old configuration.

This section only restricts Provider reconstruction; the compatibility phase of existing permission migration below is not within the scope of this article.

## Permission Migration

The old `permission(project_id, data)` table is migrated into:

```text
project/<project_id>/permission/ruleset
```

The backfill uses `insert or ignore` so repeated startup cannot overwrite newer `local_setting` rows with stale legacy data.

During the compatibility phase:

- Reads check `local_setting` first and fall back to the old `permission` table.
- New writes go to `local_setting`.
- The old table remains in the database until a later cleanup migration removes fallback support.

## Tests

- Fresh databases apply all migrations and record their ids in order.
- Reopening a migrated database does not duplicate ledger or `local_setting` rows.
- A database with only the legacy `permission` table backfills rulesets into `local_setting`.
- A recorded migration checksum mismatch fails startup.
- App bootstrap opens the migrated session store before model adapter, runtime, MCP, or TUI initialization.
- app-server startup migration failure prevents PixCode app-server connection and does not write progress to stdout.
- TUI startup migration failure returns before entering the full-screen TUI.
