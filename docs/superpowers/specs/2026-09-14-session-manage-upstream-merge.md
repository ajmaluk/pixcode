# Session Management branch synchronised upstream

2026-09-14: Direct user approval `feat/session-manage` Merge `feat/multi-device-remote-3-real-ssh-feature`(`243b87c2c0`), do not create worktree. The ID and definition of migration in this branch must be carried out first.

## Migration contract

```text
CLI schema_migration:
  0001..0019 -> 0020_provider_model_selection -> 0021_official_glm_selection
    -> 0022_backfilled_session_reasoning -> 0023_session_soft_delete_outcome

Host:
  tasks_schema_migration: 0001_adopt_task_schema -> 0002_provider_selection
    -> 0003_official_glm_selection -> 0004_project_execution_scopes
  schema_migration: 0005_projects
```

Retain upstream history SQL, checksum input with journal shape. Old ID of this branch `0020_session_soft_delete_outcome`,`0001_projects` is the historical alias of the new ID: validate the old checksum and follow the completed results without re-executing the conversion; The old record is kept for identification by the old code. The new Treasury will continue to implement the upstream steps, followed by the branch steps. An alias is used only for the ID later of this development branch, which does not allow to ignore checksum changes. Business writers must not be opened to any failure.

`touchedTables` Declare that each of the tables is moved with possible modifications, and that backups and table-by-table boundary tests are used together; Missing, empty or illegal declarations are being enforced SQL Before refusing. Upstream CLI 0020 Statement `message/part/session_entry` Statement, 0021, 0022 `session_entry`,0023 Statement `session`. Host job migration also uses a shared runner backup table and a serial attachment, maintained `tasks_schema_migration` is a checksum and columns, without inserting items into the frozen history of schema. Backup is restored to the respective journal, and business data cannot be restored but records of "transfer completed" are maintained.

CLI Host continues to monopolize the fact, text, soft deletions and results of the session, and Host continues to monopolize the attribution and organization of the project. Two Host journal sets are only historical reconciliations and do not produce double-written business status. Host 0004 Puts in what's already in this branch. automation/off-peak (a) Guarantee the availability of the project execution catalogue after moving to upstream tasks; Do not create items or assign attributions. 0005 still executed by TaskIndexRepo with settlings.

## Conduct that must be retained in the merger

- The project tree and the real roots configuration catalogue are still currently designed; Do not restore old Group/workspace sidebar.
- Project entrances are lasting through Host and Tabs only for navigation; Settings do not reverse the resurrection removed the entrance.
- Forward handshake to retain members of this branch for submission and cancellation and integration upstream RPC Dispose, close the check during handshake, close the link to the address, unify the distribution point and stabilize the source status.
- The shared agreement also registers the project workspace to prepare a snapshot of the news and resources.
- Drafts are saved simultaneously projectId and initializeFromNewTask; Use base host for user scope configuration.
- storage-migrate The dedicated entrance does not rely on provider refreshing or tool runtime preparation.

```text
Handshake -> Member/Cancel/Close Verification -> Unique Source Owner Release -> Services Replacement
           | Failed | Reconnect
           v                            v
     Recycle unreleased connections and only notify effective releases once

desktop-continuous -> same Host/CLI direct live streaming
web-remote-replayable -> shared-host attachment -> snapshot/gap recovery
```

## Authenticate scenes

1. CLI The common old library, the upgraded branch library, the upgraded upstream library and the new library are all completed in a new order; Old ID only converts bookkeeping, text/soft-deleted/retains, and repeats implementation without changing data.
2. Host upstream task schema ahead of project schema, already existing project ID/(a) The attribution/order is not re-established; New and old journal coexists, old checksum remains unchanged, and automated and idle fields can be read and written.
3. Missing touchedTables, checksum does not match and the schedule is not changed when the migration fails; A table backup overwrites the actual writing table and restores the correct cleanup of journal.
4. Keep and run the handshakes that already exist on both sides cancelled, manually reconnected, many profile/Isolate with path, remove project entrances and interact with desktop/cellular E2E; Only move the old locator and do not delete the scene.
5. Performs schema door closures, structural inspections, typechecks, lint and impact tests. The real database operation, push and MR are not within the scope of this mandate.

Results of implementation and environmental constraints are recorded below.

WCP01 With the current project design validation: a soft deletion of the database is asserted through the new UI local project with root; Full restart does not allow the re-import or resuscitation of items even if there is an old settings snapshot of the same directory. VP28 Two sets of Host journal were checked at the same time to confirm that the upstream and execution catalogue migration preceded the completion of the project migration.

## Merge authentication records

- Original branch HEAD:`00d7538a0e44d79c4dbe5ddc4e5c609233eb8057`; We're going to fix the target. `243b87c2c01ea4da6b5b6b6bdd71c4fab8e54528`.
- Protection branch was established before the merger. Directly resolves 37 text conflicts in the current branch.
- Upstream 22 CLI All checksums are the same for migration, 3 for host migration; Branch CLI It's a new move. SQL/checksum Similarly, the project migration maintains a checksum test.
- SQLite/Repo/Final specialization, etc.: 8 documents 193 adopted; Projects and attributions: 21 Documents 166 adopted. Includes old ID upgrades without rerun, checksum rejection, transaction roll-back, simultaneous migration, backup recovery for two sets of journal.
- Remote handshake, WebSocket, Window Registry, Main Attachment: 4 Documents were adopted totalling 147. Merge Added WSL Simulation model correction of contamination of cross-discribe window binder by new attachment ACK Wait.
- CLI Storage/model migration/cool recovery: 9 documents totalling 163 were adopted. The protocol uses the example to touch the default 5-second timeout in parallel with the construction; Temporary timing positioning subscribe/fork When time is spent, the diagnosis is removed, and all 12 items are separately run as original timeout, without relaxing the product or testing the timeout.
- UI Restoration, Configure Routes, Workspace Adoption, Draft Adoption; New recovery only lasts lastActiveWorkspace- Don't let the old set-up revive the navigator.
- Desktop E2E(Segregation) HOME, mock replay): VP28 and WCP01 Both spec passed; Validate migration order, first sorting, deletion of items and full restart. Where the report is `packages/desktop/.e2e-artifacts/desktop-e2e-20260914-040830-608/summary.md`.
- `storage-migrate` The dedicated entrance 3 is passed, which includes the first upgrade of the independence process, the restart of the stairwell etc. and the checksum rejection.
- `pnpm typecheck`, CLI Production code typecheck, `pnpm lint`,`pnpm db:schema:check`,`pnpm architecture:check --changed`,`pnpm test:architecture` Pass. The new structural violation is 0; lint is 0 perrors, retaining existing storages.

(a) There was no error in checking the differences in this branch in relation to upstream; It's upstream. document-skills Empty lines at the end of two files and three endspaces on the document template.

No connection this time is real SSH/WSL/Docker Equipment performed end-to-end connection, not fully tested or complete feature-boundary Codegrap scan; The remote control conclusion is limited to the return of the simulation agreement referred to above. No application upgrades on the real data directory were initiated, no changes were made to the user database, and no MRs were sent or created.
