# Todo 109: readability of the entire database database migration encryption and rollback content

> 2026-09-11 subsequent discovery: 0020 unentry messages will leave out old user-recorded thoughtslevels, assistant unrecorded thoughtslevels. Recovered and repaired by [Todo121](./todo-121-repair-backfilled-session-reasoning-level.md), pending implementation; retained the original completed record, but not considered as corrected. The only thing that I can do is to add the migration, not the frozen 0020.

> state: 2026-09-10 has achieved and completed key reception of storage, protocol and Pro local desktop; mobile/real remote joint laboratory is still not covered, external coordination has not been confirmed, see [Implementation of the accounts](../research/todo109-database-implementation-ledger.md) for details. The platform is not declared green; the actual user database is not modified, and the automatic push is not available. The original version of the line was `staging_backup @ 790884b1ce4b990583ab40625b5f283e2169eb36`. The implementation of the previous fixed current branch HEAD and record, without staging main or continuous moving, replaces the old baseline. The first phase of the pre-merger staging was `aaa486ed47ed08e522b7554d5e7d265c2475e2f1`, the first phase of the merger was `db5dfb7d401d1c8698d246cc04ed85e520cc7547`. Uploaded `0019_dwf_journal`, its number, content and checksum are preserved as before; session library migration is added from `0020`, before submission, recheck number, no renumbering, no modification of existing upload migration. App libraries are independently numbered, not mechanically assigned to the session library.

## 1. Target, priority and non-target

2026-09-10 Revised Fix is complete: you can lose the model selection by scrolling back, rolling back and upgrading, but the session/task must be open, and the read display cannot be set to the highest acceptance standard due to lack of configuration/illegal reportxception. The gaps between the User invalid Selection penetration protocol and the restore plugin are bypassing the minimum compatiblewrite; the same Timeline/Subtask structure validation is covered. The old value is not moving, migration is not rewriting, it is not running again, it is not restoring the old fieldread. The real SQL/Reader/ protocol and the frozen old Reader 106 clause were passed, and the Pro added cold start and run-through; the first time a default failure and uncovered platform such as the real record were implemented in Book E section, could not replace acceptance with just writing the disk success.

The entire Provider rebuilds the database structure and content migration involved into the formal version migration. All relevant self-hosted databases, all data tables, must have audit conclusions, not limited to the four previously listed session tables. migration retains the old field and the old value; after upgrading, rolling back, re-upgrading, the task content, session history and message cannot be opened due to changes in model configuration format.

** First constraint: moving into migration is not the same as redesigning migrationsemantics. ** Conversion rules such as Provider Identity, Selection, Reasoning Level, etc. are used to determine the decision; it is not possible to redefine who the Provider should be mapped to by the migration rule. Only when the old implementation violates the clear principles of this round (loss fields, unopen content, run read repeat relocation, etc.) can the reason be adjusted and recorded. New product discrimination is a separate decision, not a good one to change into an individual, team, succession or other model.

Do not:

- The new version does not have complete two-way sync, and does not guarantee all configuration changes during rollback.
- There is no prohibition on double-writing or full-length double-writing; whether the old version of the content should be determined by the read-content agreement, see section 4.
- It does not merge with different physical databases, build distributed transactions across libraries, or link App services directly to the specific storage of the Agent.
- The user is not allowed to change the account/provider architecture, effective selection, modelbinding, permission or ticket policy.
- Do not change external software databases (such as browser cookies library). Non-database emigration such as Provider JSON, Bot file, Wiki file, Subagent Markdown are not implemented in this round; import boundaries of the database still need to be verified.
- No cleanup is not related to old data, no bugs are not corrected, no upgrades/downgrades are done to real user directories, no automatic releases or pushes are done.

This Todo supplement/replace the old migration and rollback requirements that conflict within the database; retain their history as proof of implementation and not extend to non-database domains. In particular, it is no longer acceptable to open a single-bar message/task, and it is not important to allow degradation to be reconfigured, not content accessible. 69 104

## 2. Confirmed facts and the full library audit list

The method of investigation: current code, fixed old baseline diff, original library/real Reader test and producer/consumer-oriented search. The initial survey and the following seed list are retained as a history record; the final results are presented in a chart and verified for the implementation of the ledger. The code graph tool n environment is not available and does not claim to have codegraph approval.

### 2.1 Agent session library

The default path `~/.pixcode/cli/db/db.sqlite` is defined by the actual configuration to resolve the path. 0001 has 0018 migration and `schema_migration` record; these SQLs are no different from the old baselines that were fixed relative to the executors. The executor uses IMMEDIATE transaction, checksum, success record and error rollback. The text of the table has not changed, but the JSON content has not changed.

In memory, the 18 business table is executed, along with the migration record table. Each of the following rows must produce the conclusion and evidence of the pending ruling; the list of names is not a complete declaration.

The above is a fact before staging_backup / merge. 2026-09-10 is staged with four business tables, `dwf_run`, `dwf_actor`, `dwf_node`, `dwf_event`, and 22, which are not business tables. The four new tables are also included in the audit, retaining the updated durable journal design, without prior implementation of dynamic workflow functions, and without executing the internal preview library deletion operation mentioned in their comments. `sqlite_sequence`

| Table               | The content must be checked                                                                                                 |
| ------------------- | --------------------------------------------------------------------------------------------------------------------------- |
| session             | Data, abstract, restore related structures; content and identity links are maintained                                       |
| session_entry       | All types, including runtime/model_selection; not just currentselection                                                     |
| message             | User selection, assistant, actual source, input intent, nested metadata                                                     |
| part                | All Part types, especially model switching, subtasks and toolresult associated                                              |
| session_input       | Persistent input facts such as input payload, queue/guide; missing model/model unknown                                      |
| session_target      | Target, run links, restore information                                                                                      |
| session_task_link   | Father's task relationship and model                                                                                        |
| workflow_definition | Definition and meta_json                                                                                                    |
| workflow_run        | The following is a list of the most commonly used methods for calculating the value of a data set.                          |
| workflow_activity   | Opts_json, result_json, error_json and subsession associated                                                                |
| workflow_event      | The event type, payload_json, order                                                                                         |
| model_usage         | Model source, level, raw usage/provider metadata                                                                            |
| turn_usage          | The volume is associated with Turn                                                                                          |
| tool_usage          | The tool usage is associated with calls                                                                                     |
| local_setting       | namespace/key/value, discarded record original value                                                                        |
| permission          | This wheel does not affect the old permissions structure, and by the way delete does not relate to the compatible mechanism |
| input_history       | Input and attachment structures                                                                                             |
| todo                | Content, state and order                                                                                                    |
| schema_migration    | History ID/checksum/record not changed, only new migration added                                                            |

Seeds known to be harvested: `codecs.ts` read when converted User/Assistant/Timeline/Subtask; `repositories/model-selection-migration.ts` restore migration selection when `session-entries.ts` has new member packaging and old field preservation. `usage.ts` is a change in the name of the TS part, and cannot be renamed SQL column or history fact.

### 2.2 App Taskbook and other libraries

The default `~/.pixcode/v2/tasks-index.sqlite` is. TaskIndexRepo, AutomationRepo, OffPeakTaskRepo, and the other three independent databases that each maintain a single migration version cannot be mistaken for shared libraries.

| Table/scale                                                  | Known situation and audit requirements                                                                                                                                                                     |
| ------------------------------------------------------------ | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| tasks                                                        | Column, meta_json, search content, workspace identity; relatively unchanged baseline also gives the conclusion                                                                                             |
| task_groups, task_group_members                              | Grouping and membership; migration cannot lose listentry points                                                                                                                                            |
| task_group_view_node_orders, task_group_workspace_bootstraps | Order and workspace related                                                                                                                                                                                |
| automations                                                  | New model_selection with old model/provider/thought_level; decentralizedimportentry point                                                                                                                  |
| automation_runs                                              | New model_selection; history execution source cannot be reinterpreted with currentrentaccount                                                                                                              |
| off_peak_tasks                                               | New model_selection; old model/level and Ticket associated, repair path read                                                                                                                               |
| The new migration record                                     | Only bookkeeping at library level, designated/implemented according to final design                                                                                                                        |
| Other owned databases                                        | Search builds libraries, drives, paths and writeentry points, adds to the list; no relevant libraries explicitly exclude the reason for the leak, and do not use either libraries as a reason for the leak |

Current App Repo is available in their respective CREATE TABLE / ensureColumn, Automation initializes link import old selection, Off-Peak in list/get, and path restores old selection. The integration mechanism must be implemented, but other necessary formatting/subtracting actions must not be lost.

### 2.3 Audit methods and accounting field

Each library record: real path source, owner, openentry point, drive, already migration, version/lock, full table and testentry point. Each table/fieldrecord: old producer → disk format → existing conversion → new consumer, source submit, target new field, reserve field, convert rule source, whether or not the minimum compatiblewrite, test evidence, implementation/verifystate are available.

You must check the producer and restore/copy/import/ordinary updateentry point, not just the diff Repository. Normal JSON repositories are unchanged and may write new shapes. Repair of the required application layer is limited to ensuring format closures and readability of content; the UI does not directly access Repo.

## 3. Official migration Implementing the contract

```text
Open the actual database
    -> The library level migration Access to Transaction Lock at entry point
    -> Check it out. migration ID
         It's been recorded. -> validation checksum -> Don't run again
         Unrecorded -> Structure and data conversion -> successrecord
    -> The same transactions submitted data to Migration Record
    -> To the Repo / The migration database is open

Real execution/writefailure -> The first is the return of the half-migration success record.
Upgrade after rolling out the old version -> It's finished. migration No running; lack of new configuration as a failure to handle
```

1. Reuse of the session library has been implemented; other repositories are guaranteed to be the same. History migration No editing, no renumbering, new IDs implementing pre-check conflicts Checksum is not a clear failure.
2. Each physical library is an independent version, independent transaction; any previous initialization sequence of multiple Repos in the same library must be secure. Multi-window/multi-processes are coordinated through database locks and transactions to reconfigure the checkversion, without relying on memory bulk or guess waiting time.
3. New libraries, entire old libraries, and previously distributed Repo libraries that have only partially initialized tables should be securely accessed. There is no migration record that does not represent tables/columns: initialize migration to verify the true structure, not capture all SQL errors and fake success, nor directly complete a complete complete complete false version.
4. The following table, column, and history format are converted to migration, Repo will not update again and again. The original versionupgrade behavior requires that the equivalent be retained or proven, without the need to delete the unrelated migration.
5. The transaction is held by the executor, and the non-direct nested call will automatically convert the old entry point of BEGIN/COMMIT. Prioritize SQL that is clear and quantifiable; do minimal extensions when local code steps are required, fixed-step validation/version, and do not rely on the online Resolver that can rewrite historyysemantics as business changes.
6. Do not search for OAuth, rights, Provider Registry or remote services in a transaction. The database uses a cross-border/batch process to maintain the required atomicity, and to load incomplete amounts into memory.
7. Regular business Reader will no longer use this round of old field replay. Clear old data importentry points can be reused for definitive conversion, but must mark the import boundary, not import each start/read packaging, and not rebuild degradation detection and automatic re-migration mechanisms.
8. The migration that has been recorded cannot be run again due to the absence of a new field; the new version cannot be resurrected after the blank selection.

## 4. Old data is retained with minimal compatiblewrite

### 4.1 Migration only adds new versions of the expression

- All the original columns, old fields and old values are preserved, not renamed, not deleted, not covering the old Provider values with a new Provider ID. The unknown additional field is also preserved.
- The company decoder output covers the entire line of old field. When the new old format takes on the same object, the storage layer adopts new members that do not conflict; for example, Timeline can consider alternative storage fromModelSelection/toModelSelection, Subtask can consider modelSelection, and eventually name storage spec. These are candidates to be implemented, not requiring changes to the full link protocolfield name.
- The new logic port can maintain the current shape, with the adapter responsible for disk mapping; not for the compatiblenew other business selection authority.
- ID, external keys, sequence, time, etc. are not changed by format migration; if semantics requires new derivative records, use the ruled rule and specify the source without changing the old record.
- Keep the presence of the index field and the value/content, without requiring the same text bytes to be added after the JSON member; the unmodified row should remain unchanged, and the array order, form and attachmentreference cannot change.
- When this migration has not been performed, records with clear old sources are allowed to be reconstructed and cover the current target new field; the unlaunched error middle mode is not suitable, and new records that are missing from old sources are not transcribed. The migration version decides whether to execute, and cannot re-jump the new field as the general rule of the wheel.

### 4.2 Is written as unbiased as possible, with access to content prioritized

```text
New edition of Migration / new / Changing the record -> staging_backup The truth Reader
    Content can be opened, only model configuration is lost -> Written in two parts
    Content can't be opened due to lack of old field   -> Complete the minimum necessary compatible field, double-write when necessary

Continued upgrades after use -> No weight is done migration
    Lack of new configuration -> Open content as usual; perform pre-selection/The following is a list of the official languages of the United States.
```

- It does not require all new and old fields to be consistent, nor does it require model configuration changes during restore rolling; it does not require duplication because a pure model does not match.
- If the old version is unable to open the single-line task, message or session content due to lack of required field, it must be repaired, not just to prevent library or list failure.
- Each of the examples used to freeze the actual Reader and subsequent pathverify. You can't just prove the existence of JSON.parse success or field, nor can you just veriymigration the old record and miss the new version/modified record.
- The whole object of normal save, copy/fork cannot be replaced by deleting the old snapshot that has been saved. Keeping the original value and continuing reverse updates are two things; the necessary double-write should recordtriggerpath,field and the irrevocable grounds for not establishing a universal, all-domain double-write framework.
- The new version of the business is still read only to new structures; the compatible old field is only used for migration and old version read, and does not restore the old field running underground. The non-constructive misleading history identity is only filled in; if the minimum compatible value cannot be determined by the existing decision, isolate the question.

## 5. Convert semantics and dealing with configuration failures

1. A clear Provider ID/level definiteness mapping is available; changing the representation format is not the same as changing business facts. The new rules are not designed to move into migration.
2. The next execution selection of the save file is the execution source of the save file and the execution history of the file. The former is moved by the rule in the domain to which it belongs; the latter cannot be executed by the account, team or current that is currently logged in.
3. The old record model/models are not reliable, and cannot be restored. Keeping the old source, giving a clear processing result, allows migration to be completed normally; completing means processing according to the rule, not saying that every model configuration is restoresuccessful.
4. Configuration failure cannot cause the entire message/task/session to resolve failure, and cannot return the contents to a false blank record after ingesting it. Content display/browsing separates validation from execution: when required to execute and configuration is not sufficient, explicitly instruct additional configuration, and do not sneak up on model selection. History does not re-engineer semantics that are already legal.
5. A real database performs a failure, a conversion failure that will damage content or destroy structure must be rolled back and not jumped after catch. Problems such as JSON deformation are classified according to the affected content and original behavior, cannot be expanded to reconstruct the empty database, nor can model configuration upgrade be started as a default to the entire database.
6. Repair is done by default depending on account resolution: Check for decision and Ticket binding. The part that can be determined is moved to migration; it is not true that the configuration can be restored in default, no re-binding of the Ticket, no hiding the relocation back to the list/get. If an existing valid ruling requires another automatic restore action, the conflict request ruling shall be retained and not automatically revoked.
7. migration does not check the execution qualification, and does not mean that the task after the migration must be running. The existing validationcontinue of the Provider/Rights/Model/Ticket remains within the execution boundaries.

## 6. Impact Faces, Owner and Abstract Protection

Modeling planning; persistence/recovery modification, non-UI redesign; Database emigration is the storage layer of the process, and UI/Host projection cannot be a secondary content authority.

| User entry point/state                                    | Shared achievement and authority                                       | The boundary between draft/default and submit                                                                        | Models/isolations that must be maintained                                  |
| --------------------------------------------------------- | ---------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------- |
| This is a list of the most important things in the world. | TaskIndexRepo / tasks-index.sqlite; list the authority of the metadata | No changes to user drafts because the browser is not running all agents                                              | WorkspaceIdentity is not to be confused with Path                          |
| The first is the "Show Me" section.                       | The user interface is designed to be a user-friendly interface.        | Read does not require model execution; execution still with existing selection/binding                               | The database in local/SSH/WSL/Docker is run by the actual owner migration  |
| Automation list, edit, run records                        | AutomationRepo / tasks-index.sqlite                                    | edit automation configuration, not session draft; missing configuration in existing execution entry point processing | Do not change the automatic run, schedule and activate state               |
| The time list, edit, ticket                               | OffPeakTaskRepo and the existing Service / tasks-index.sqlite          | No automatic account or ticket change by ordinary read                                                               | Keeping the execution semantics of the already binding Ticket              |
| Mobile phone open                                         | The same shared-host and SessionStore/Repo affiliates                  | When mobile phone is not new independent migration or running independently                                          | The software is available in desktop-continuous and web-remote-replayable. |

The shared migration assurance and storage conversion are different for each library owner, form contract, Selection meaning, and the time of submission/execution of each business. Keeping the public validation of the API/Model, not changing the source of the candidate's generation, default/inheritance; not turning storage compatible into a running underlying.

The root of the encoded code (s) is the relative root of the encoded code (s):

- must-inspect: `apps/pixcode-cli/packages/adapters/src/storage/session-store/{migrations,migration-runner,codecs,sqlite-session-store}.ts`, `repositories/{session-entries,model-selection-migration,messages,usage}.ts`; this format, transaction and read and write owner.
- must-inspect: `packages/services/src/session/{taskIndexRepo,automationRepo,automationSelectionMigration,offPeakTaskRepo,offPeakTaskService}.ts`; with openentry point and decentralized relocation.
- must-inspect: Session message/Part/input producer, restore, fork, import, etc. Direct consumers; the actual symbols and paths must be matched in the implementation of the account, and the entire audit must not be replaced by current seeds.
- should-inspect:task projection, session history hydration, automation and time-to-peak; demonstrate that configuration failures do not interfere with content and do not alter execution semantics.
- Conditional: desktop/mobile shared-host, remote workspace, different OS file locks; verify representation by path difference, not re-proclaim the protocol.
- Invariant-only:Main/relay does not support migration or business state; storage boundaries do not depend on Runtime specific implementation; model selection drafts do not submit timing.
- Evidence-only: existing Session migration, Repo, roll reader test is only reusable evidence, and not a full coverage claim due to the presence of the test.

Chart: Add the planned entry point for this Todo for capability.task-persistence; keep the original owner relationship. The old default ModelRef/Oldqueue owner explanation in the diagram may be outdated, listed as graph-drift-candidate, not as a redesign basis for this round; no codegraph is available, current does not claim to have traversed the entire call chain, and the implementation of precise call-side verification is required.

## 7. Deciding record, state combination and test plan

### 7.1 Has confirmed the border

| The ruling                 | Final requirements                                                                           | The program was cut                                                              |
| -------------------------- | -------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------- |
| D 01 Scope                 | All relevant databases/full tables, and check staging_backup                                 | Just look at four session tables or just look at SQL diff                        |
| D 02 migrationsemantics    | The shutdown mechanism, not redesigned, has been decided                                     | Migration automatically selects individuals/teams/other providers                |
| D 03 is maintained         | The old field and value are retained, while the new format is retained                       | The original name, decoder, all objects covered                                  |
| D 04 Intermediate mode     | Uncompatible Unuploaded middle mode, unimplemented migration                                 | The new field is forbidden to convert.                                           |
| D 05 Going back and forth  | Content readable, configuration allows to re-select, migration completed, no running         | Build automatic re-migration system for re-rolling                               |
| D 06 Double written        | Double-write is double-write; the minimum required double-write when the content is not open | Prohibited/complete reverse sync                                                 |
| D 07 Lacking configuration | Successfully complete migration, browse normal, and perform separate processing              | A model configuration failure blocks the entire library or loses the entire item |

Test dimensions: database/repo initial order; new library/full old library/partly initialized old library; migration unexecuted/executed/failureretry; old record/new version/new version modification; configuration complete/missing/uncertain; single process/multi-process; local/remote content owner. Not opening full-model full-account Desc: Conversion does not rely on current interest, as demonstrated by offline/empty Provider representative scenarios.

### 7.2 Accepted Scene and Coverage Line

The following table defines acceptance; the actual result of 2026-09-10 is shown in section D of the implementation ledger. DB 109 - 01 13 has completed the key assert; DB 109 - 14 partially verify that the mobile phone/real remote joint probe is not expected to pass. The ID is stable.

| ID       | Setup → Action                                                                                     | The core assert                                                                                                                                                         | The evidence layer                                       |
| -------- | -------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------- |
| DB109-01 | All the stations of the fixed old base lines → upgrade                                             | The entire table has a conclusion; the new field to be converted is correct; the old field/unknown field/original/attachmentreference is not lost; no line is unchanged | The original SQL/JSON + current Reader                   |
| DB109-02 | New library, partial table/column library that already exists but no account → Initialization      | Combine the correct structure and record, not cover the wrong content, not ignore the real SQL error                                                                    | SQLite is integrated                                     |
| DB109-03 | The library has been moved, re-selected/cleared → Reopened multiple times                          | No re-run, no resurrection of old selection, no dependence on the new field to determine whether or not the version exists                                              | The book + Reader                                        |
| DB109-04 | Unexecuted migration, with old source and unuploaded target value → upgrade                        | Rebuild target fields according to old sources and determine rules; old values unchanged; no old sources unhard set                                                     | Convert the monometry + the raw data                     |
| DB109-05 | Injected in the middle of the atomic migrationwriteerror → Reopen retry                            | The successretry is performed only once, with the data and record rolling back at the same time.                                                                        | SQLite is injected                                       |
| DB109-06 | Multi-process open at the same time, Repo initiates sequence changes                               | The library is only used once, does not expose the semicircular state, and locks/waits/error correspond to existing boundaries                                          | Multi-connection/process integration                     |
| DB109-07 | The migration has been applied. Change checksum → open                                             | Clearly reject, quietly run back/change the ledger                                                                                                                      | The execution test                                       |
| DB109-08 | Offline/not logged in/Provider empty, with transferable and uncertain selection → upgrade/browsing | Definition conversion unchanged; lack of configuration does not hinder content; no account network calls                                                                | storage + Service                                        |
| DB109-09 | New version of Migration/new/ Modified representing record → Old version true read and display     | Access to each task/message/session content; model configuration allows for loss; double-write whether there is concrete evidence                                       | Freeze Reader + Content Projection + Concentration E 2 E |
| DB109-10 | After upgrading, roll back the old version of new/modified data → Re-upgrade                       | The migration is complete, no running; the lack of new configuration does not cause content failure; continuue can be selected again                                    | Double version Temporary library + UI/protocol           |
| DB109-11 | There is a history Timeline/Subtask/input/target/workflow/usage → migration and restore/copy       | Related/ordered/original actual execution source retained; not reinterpreted with current accounts                                                                      | The original library + restore consumer                  |
| DB109-12 | New version selectionupdate/copy/fork/old backupimport → regular read                              | Unfortunately, the old snapshot is not deleted; normal Reader does not read the old field bottom, and the obvious import boundary is not spread out.                    | Writer/Reader + import integration                       |
| DB109-13 | Old record containing Ticket, not identifiable → migration/list/executed check                     | No override, no list/get override; no real task is started, according to the existing resolution processing configuration                                               | Service/Repo fixture                                     |
| DB109-14 | The following is a list of the different types of desktop, mobile phone, and mobile phones.        | Identity isolation; phone reuse owner; no change to continuous/replayable semantics                                                                                     | Focus from end to end                                    |

Pruning: does not require the entire model configuration to be backward-compatible, does not require the actual model to veriydatabase, does not perform cross-architecture atom upgrades, does not cover all old formats. The default/inheritance behavior of an existing product is not a bug rewriting.

### 7.3 Pre-implementation data back and E 2 E transmission

- The actual discovery structure changes before updating the corresponding spec such as `apps/pixcode-cli/docs/design/v2/local-setting-migrations.md`, `apps/pixcode-cli/docs/design/v2/session-persistence.md`, `docs/task/task-sqlite-index.md`; not writing the name of the candidate field of this Todo as an established fact.
- CLI leaders who completed the database structure changes as directed by the Agent before implementing the CLI; no messages were sent to external sources this time.
- Write the interaction E 2 E prereadcurrent conversation declaration, case catalog, coverage matrix and E 2 E workflow, fill in the corresponding requirements/coverage line according to the DB 109 scenario, using the e-case-lifecycle e 2; repeat and extend the implementation phase with both pending coldhistory cases, not automatically converting.
- File fixture: Temporary library is generated on a fixed old baseline, requiring old Reader frozen source SHA; no real account/user library is required. Provider using offline fixture, model execution is not required; verification is required to perform controllable replay/testmodel after selection.
- The process is handshake and clear barrier, without any arbitrary sleep. The first step is to complete the core storagetest, and then share the build to verify the desktop/remote representation; the mobile environment limits the actual record.
- The existing `apps/pixcode-cli/packages/adapters/tests/session-model-selection-migration.test.ts` can be reused; the executor, Repo, and the old Reader test are listed in the implementation ledger to specify the specific file and result.

## 8. Execute batch, wait for confirm and complete standards

### Implementation of batches

- [x] A: Fix the new old baseline, complete the database/table/field/producer/consumer full account; first specify the minimum compatiblewrite list and test.
- [x] B: Migration entry point versioned by library gateway, dealing with existing library unaccounted, partial initialization and concurrency; move to this round of structure/data conversion, maintaining rulesemantics.
- [x] C: Unified new storage Reader/Writer/restore/copy/import boundaries, delete replaced old logic, and complete the minimum necessary compatiblewrite; configuration missing and contentread separated.
- [x] D: Full batch freeze dual version Reader, type check, lint, architecture and Pro series E 2 E; full set of dual-directional review and submit capsules. Both failures and cross-device constraints are listed in the accounts and not written in pass.

### Confirm items are processed

The general product principle has been decided and no more repeated inquiries. The content to be determined for the code audit includes: whether the libraries have any gaps, new storage names for the same field, which old readers really need the minimum double-writing, whether the identity of the clock exists in conflict with existing rules for current decision making. The direct implementation of the Todo Decision; the isolation of the data required for new product semantics or irreversible real data operations, cannot be used to hold read bypass indefinitely.

### Completion of the standard

- [x] All relevant changes to the own library, the full table and the content of this round of persistence are traceable; no unexplained omissions.
- [x] Formal migration covers the necessary structure/data conversion, the old entry point is deleted or the explicit import/non-related reason for retaining it.
- [x] The old field/old value and content are retained; the new normal read version no longer uses the old field as the data source in this round.
- [x] Upgrade, roll back, re-upgrade content is accessible; new/modified data is covered. Allows configuration to be re-selected, and does not allow content failure to be covered up with empty list/empty message.
- [x] All duplicate writing is the least necessary and has old Reader proof; duplicate writing projects also have readable proof.
- [x] A single execution, failure roll, checksum, concurrency, lack of configuration and offline scenario pass; execute qualification validation and migration separation.
- [x] Overall review has decided to convert semantics,Provider/Selection/owner abstract and cross-cutting isolation; untested and really pending decisions are as valid records, not completing document or local test delivery.
- [ ] The CLI coordinator is responsible for the release of the 109 - 14 mobile shared-host/real remote joint laboratory. This item does not affect the execution of the completed code declaration, but cannot be called complete verification.

## 9. Current disc record

2026-09-10: Todo was created according to the latest user decision; only record planning has not been implemented. Initial verification of the session library 18 business table and original migration mechanism, App 3 Repo and the library and decentralized migration entry point. Full-volume audits, dual version readers, failures/concurrency and virtual verification are all required.

2026-09-10 implementation started: Fixed staging `aaa486ed47` has been merged in the independent integration branch, no obvious conflict, no joint file modification; all seven current document submissions are retained. The upstream is mainly for 0019 DWF journal, shareattachment/pre-check, Start quota reminder to weigh in, workspace style and development start/architecture tools improvements, not re-porting as upstream submissions. The entire batch of 22 files 328 articles App single-testing, 3 files 68 articles Agent storage/selectionmigration/attachment single-testing, root typecheck, lint(42 warnings/ 0 errors) and architecture check were passed. Verify the original database with the real runner, and the original 18 SQL/book/old table structure and sample data are unchanged, four new tables are available, the new open book is unchanged, and the external key check is passed. The mergeverify will not be performed on desktop/mobile machines when Todo 109 is implemented or fully approved. 18 19

2026-09-10 Implemented with the new Agent 0020 and App 0001 / 0002; full table protection covering Agent 22 and App 8 tables. Remove the old read/restore conversions with the default replacementwrite, and replace the user/timeline with the minimum compatible objects and fork snapshot protection that froze the old Reader evidence. Agent: The entire 195 article, App: The entire 123 article and the supplementary 14 article were passed; Pro isolated desktop case sequence four cold start/reset scenarios were passed. Specific command scope, old error document assert/Agent lint/knip, both failures and remote/phone limitations see execution ledger, no merge count, no hidden unmetered.
