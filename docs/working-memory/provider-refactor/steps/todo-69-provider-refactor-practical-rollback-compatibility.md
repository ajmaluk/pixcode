# Todo 69: Provider reconstructed for practical rollback compatible

> The 2026-09-10 database scope adds the ruling: the subsequent implementation is set to [Todo109](./todo-109-database-migration-consolidation-and-rollback-readability.md), with the old baseline fixed as staging_backup@790884b1ce. Try to write as many times as possible, but the minimum necessary compatiblewrite is required when the single-bar task/message/session content cannot be opened after rolling back; configuration loss is re-selectable. All relevant library migration openings, the old field/value retained, and the new normal read version no longer repeatedly reloads. The old scope of unbiased writing and allowing individual content to be unreadable is no longer binding on this database work; history evidence and non-database decisions are retained.

> verify attribution update (((2026-09-09): This article is about the remaining default/failure/manual promotion uniform transfer of [Todo102](todo-102-verification-debt-closeout.md), close to the independent verify sequence in this article; history evidence is preserved, transfer does not represent test approval.

> state: Implementation with phase acceptance completed (2026-09-03); not running the full old App rolls, evidence range see Implementation report.
>
> The first is the 2026-09-03 update. This article replaces the previous multi-disciplinary continuing dual-writing program.
>
> Review baseline: current branch `eb8b9deee500` and workspace; rollback target only for `origin/staging@6e781fdd9029`.
>
> 2026-09-09 Follow-up Decision: User specifies that the old field cannot be deleted or empty due to new selection access, both Off-Peak edit/Wiki save must retain the old value, without requiring continuous reverse duplication; Session decision changed to the original entry.data new modelSelection and retained the old identity/levelfield. Subagent Markdown has ruled that readability swaps and user directory field migrations along [Todo97](./todo-97-subagent-markdown-in-place-migration-and-legacy-read-audit.md) have been ruled out; its previous listing of pending review items is misreported and has been revoked. The first is the [Todo104 §6.18](./todo-104-pre-release-schema-review.md) (m 2, originally Todo 99). These are implemented additions that do not modify the existing verification facts of the Reader freeze, nor restore the original Bot filewrite.

## 1. Target and final decision

After rolling back to the staging version above, the old App can be started and the main data before the upgrade can still be opened. The individual message, task, and model selection that allows new versions to be created or modified is degraded; the older version does not require a complete understanding of the current Provider architecture.

Only processing will allow the entire file, collection or App to be unreadable with critical compatible problems, and not maintain a large amount of old code due to the semantics loss of a single new version of the record.

```text
Current versionwrite data
        |
        v
staging The truth Reader
        |
        +-- The new field can be ignored / New column / New file
        |      `--> Not adding compatiblewrite
        |
        +-- Only affect individual new messages or tasks
        |      `--> Accepting explicit list degradation without adding compatiblewrite
        |
        `-- A new version of the record causes the entire file or collection to be rejected
               `--> Fixing the Physical Compatible Borders
```

The final scope:

- Provider Config, Session, Off-Peak, Automation, Account Settings, Subagent, Repo Wiki are not continuing to double-write the old field.
- SQLite maintains incremental, empty Schema changes without performing destructive downgrades.
- **Bot Config and State are the only known full-domain failure risks in this review, with fileversion isolation and no continuous duplication. ** The world is changing
- Model/Reasoning is not a new record processing, as it is not a new generic version of the Encoder, compatible DTO or model 2 fact.
- The current version of the old data should still be maintained as a one-way upgradeeread; cancel downgrade is not the same as deleteupgrade Importer.

## 2. Verified read boundaries

This round controls the current Writer and the freeze staging submit file names, strict Schema, null processing, list analysis and failure ranges. The following table is a code fact, no longer used as a basis for implementation if the older version does not support the implementation.

| The field          | The real read behavior of staging                                                                 | The permitted roll-down                                                               | The ruling                              |
| ------------------ | ------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------- | --------------------------------------- |
| Provider Config    | Read the old `config.json`; current version only writes the new `provider_config.json`            | The new Provider/Template changes are not visible using the pre-upgrade configuration | Written in two parts                    |
| Session            | `runtime/model_selection` is recognized; message,Part,Entry is a loose JSON read                  | New model metadata, Reasoning or individual new message display may be degraded       | Written in two parts                    |
| Off-Peak           | The old `model/thought_level` is empty, with no additional lines affecting the read               | The new task may use staging as the default model                                     | Written in two parts                    |
| Automation         | The old `model/provider/thought_level` is empty, with no additional lines affecting the read      | New task and run fail to ensure freeze selection of new versions                      | Written in two parts                    |
| Account Settings   | Non-strict Schema, ignoring new fields, providing null default for missing old fields             | Account connection or planselection may need to be re-selected                        | Written in two parts                    |
| custom Subagent    | Frontmatter only read known field, not reject the entire file because of the new `modelSelection` | New open model selection degraded to inheritance or default                           | Written in two parts                    |
| The Subagent state | The new model covers the field, while the new model is ignored.                                   | Model coverage is lost and `disabledAgentIds` is still retained                       | Written in two parts                    |
| Repo Wiki          | The new Reader is easy to sort out JSON.                                                          | Readable and reproduced wiki content may require re-modeling                          | Written in two parts                    |
| Bot Config/State   | New and old Options in the same file are strict, but field sets are incompatible                  | Not accepting the full Bot configuration/state is rejected                            | Versioned file isolation                |
| Model/Reasoning    | No independent persistence medium                                                                 | Decisions made in the fields covered                                                  | Not built as a general-compatible layer |

This proves that the Provider reconstructed the relevant field will not be rejected by the old Reader domain, not the same as the complete launch, display and execution of the old App. The implementation of the record must distinguish between static review, targeted test and virtual rolling evidence.

### 2.1 Provider Config

The current official file is `provider_config.json`. The old `config.json` was used for one-time upgradeinput only, and the current repository did not rewrite it or generate backups. The existing `packages/services/test/providerConfigRuntime.test.ts` file is fixed by the fact that the old config.json imported the same directory as the provider_config.json, did not copy the old file and did not backup the query test.

Therefore, staging and rolling continue using the pre-upgrade configuration. The new Template examples, Provider and Personal Model Rule are not reverse-sync. Restore dual Provider configuration authority is prohibited because some new models are not enforceable after rolling back.

### 2.2 Session

Freeze staging has been defined as `runtime/model_selection`; the Session Store uses the `message.data`, `part.data` and `session_entry.data` as the consumer pathread after using `JSON.parse`, rather than the strict new old mutual schemes for the entire Session.

The Provider/Model identity field of Session Selection is still readable, and the current `options.reasoningLevel` may be ignored by the older version. The new model subdata of the User/Assistant/Timeline/Subtask may not be understood by the old display or execution path, but cannot be derived as a database or as a whole session list.

The following is a list of characters that first appeared in the soap in 2009, by order of first appearance.

- The old `model.providerID/modelID/variant` of User Message;
- The old `providerID/modelID/variant` of Assistant Message;
- The old Selection field in Timeline/Subtask;
- The old `thoughtLevel` of Session Entry.

currentversionread old Session, recognize default selection, ensure history can be opened by Todo 70, and not expanded to double-entry by Todo.

### 2.3 Off-Peak

Current `off_peak_tasks` has added the empty `model_selection`, keeping the original old column. The currentcreate logic write:

```text
model_selection = Full ModelSelection
model            = NULL
thought_level    = NULL
```

The frozen staging Row type and `rowToTask()` are clearly accepted as empty, and are mapped as `undefined` respectively. So even if `list()` is directly related to `map(rowToTask)`, these new versions will not be dragged down lists due to the lack of the old modelfield.

The staging paths are used only when the old modelfield exists, otherwise they run their own lacking logic. After rolling, the new task may no longer use the originally selected Provider/Model/Reasoning; this is a clearly accepted degradation, with the unambiguous `model/thought_level`.

Note: The old line without current `model_selection` causes the **currentversion**restorefailure, which is an upgrade Decoder/restore error, and not a reason for requiring current Writer to reverse-write.

### 2.4 Automation

Current `automations` also retains the old empty column, and new empty `model_selection`; the newly created task's old `model/provider/thought_level` is empty. The freeze staging Reader allows for a load list of these columns to be mapped to a null-compatible array.

The new task may be staging default model after rolling out, and the `automation_runs.model_selection` cannot be understood by the older version. In order to avoid this, the current Registry Provider ID is mapped backwards to the old Agent Provider list, and the old model column is written in pairs.

### 2.5 Account Settings

The currentfield is `providerFamilyConnectionSelections`; staging uses `modelProviderFamilyModes/modelProviderFamilySelectedKeys`. Freezing staging of Settings Schema is not strict, will ignore the new field and leave the missing old field missing as empty objects, and the entire Settings can still load.

The user may need to re-selectionaccountconnection after rolling back. staging Follow-up save Settings may also remove an unrecognized new version field, and again need to be re-selected when upgrading. This is a decay in reconstructed settings that does not maintain the continuous reverse projection of the new and old Family selection.

### 2.6 Subagent

The staging Parser of custom Agent Markdown only selects the known Frontmatter field, ignoring the current `modelSelection`, and thus does not reject the entire Agent. Modelselection can be degraded to inheritance or default.

The `agents-state.json` staging Reader is also a simple way to sort and select:

```text
staging                              currentversion
-------                              --------
builtInModelOverrides                builtInModelSelectionOverrides
builtInThoughtLevelOverrides
disabledAgentIds                     disabledAgentIds
```

Therefore, the inbuilt Agent's disablestate is still readable, and current model coverage is ignored by staging, which does not cause the entire Agent collection to disappear. Both storage systems are different from the old modelfield.

### 2.7 Repo Wiki

`repoWikiStorage.ts` uses a loose `JSON.parse` for Wiki and Draft, not strictly new or old mutually exclusive Schema. The wiki subject is still readable after rolling out, and when the current `modelSelection` is not recognized, the re-generation may be done using the old version default or requiring a re-selection.

The `generationModel/generationOptions.thoughtLevel` is not reverse generated.

### 2.8 Bot: A Hard Exception to the Confirmation

Current and staging are all using `bot-config.json`, `bot-state.v2.json`. But `botCurrentOptionsSchema/botDraftOptionsSchema` is `.strict()`:

```text
staging Options                    current Options
---------------                    ------------
model / thoughtLevel               modelSelection
mode / ...                         mode / ...
```

After the current version writes the file with the same name into a new structure, staging will be done by rejecting the unknown `modelSelection` file. The repository then returns the Bot Config to the legacy file or empty state. This will affect the entire Bot data, not the loss of a single new selection.

The new field is invalid: staging rejects new field, current strict Schema also rejects old field. The physical file must be isolated.

Additional verification: current has deleted the Bot Model Cache Repository, no longer writes `bots-model-cache.v2.json`; the old cache remains unmotivated, staging can continue to be used, and no newcachefile compatible program is required.

## 3. Bot Minimum Implementation Design

```text
Upgrade the previous file
├─ bot-config.json
└─ bot-state.v2.json
          |
          | The response v3 When the file doesn't exist, just import
          v
currentversionfile
├─ bot-config.v3.json
└─ bot-state.v3.json
          |
          `--> current Repository The only authority on reading and writing

Back to the drawing board staging
└─ The file is old, unknown and untouched. v3
```

Implementation requirements:

1. Config and State are both versions separated, and cannot be just a migration state, but missing strict Config.
2. The file name and content version are upgraded to v 3.
3. When the corresponding v 3 file does not exist, the original old fileeread is converted to a single-way, repeatedly, and written v 3; the old file is not rewritten, not deleted.
4. v 3 will no longer add, repair or cover current data from the old file after its existence; no stealthy return to the old configuration due to current file corruption.
5. The old version of the file is not created, and starts with the empty v 3 when there is no old file.
6. Create, edit, delete Bot and update Draft/State are written as v 3.
7. The identifiable old modelfield is converted to the current ModelSelection; the unidentifiable selection is left blank, the subject Bot data is retained, and no Provider guess is made.
8. Continue to use existing filewrite and repository boundaries without adding two-file distributed transaction or a general dual-write scheduler.

The `bots/storageMigration.ts` is not the same as the original `findUniqueProviderByModel`: existing `migrateDraftOptions` will look for other providers by model name when the old provider is not matched, and `thoughtLevel` will also cover the old `modelSelection.options.reasoningLevel` with the new 3. The two old logics must be deleted/corrected before entering v 72 and replaced by the explicit identity conversion of Todo; the new selection recognizes its own field only and cannot be determined if it remains empty, without changing the route by model name.

The old file is a snapshot before the upgrade, not a sync copy. After rolling, users see the bot configuration and state before the upgrade; new, deleted or modified bots during the new version do not guarantee rolling in the version. This is the clearest product line.

First import can be completed with another v 3 file that has not yet been generated the next time it is started; this one-time import error cannot be made for continuous rewriting every save. Each filewritecontinue uses an existing secure write mechanism, and failure is not disguised as success.

The context is injected by the service assembly layer: the usual Bot default configuration uses the host's model and current loginconnection; the old state with `workspaceIdentity` can only use the remote model fact, and the old coding plan cannot be interpreted using the local account. If the remote is not connected or there is no access to the context of the account, and the binding remains empty, the subject state is usually imported. The new file's resolution/IO error is exposed to the caller, the old file is not read back, and the corrupted file is not written to blank.

## 4. Range constraints and relationships with neighboring Todo

The product changes are only for the Bot Config/State file isolation and its single-way upgradeentry point. Other domains keep current single to upgraderead, not new downgradewrite.

It is forbidden:

- Provider Config reverse sync;
- The first is the "Sessions", "Off-Peak", "Automation", "Settings", "Subagent", "Repo Wiki", and "Signal" and "Signal".
- For compatible versions, the Reasoning level is muted or the Agent Provider is guessed.
- The first is the General Selection Encoder, the compatible DTO, and the second Config/Registry authority.
- The first is the "Destructive SQLite Reduced Migration".
- Currentversion continues reading freezes old file to fix current data.

```text
Todo 69currentversion -> staging Downs and downs
└─ Preventing the entire domain from being outdated Reader The current hard point is Bot file isolation

Todo 70Old Session -> currentversionupgraderestore
└─ New and old field judges, reliable migration, fail Selection Open to history

Todo 71In the current version Composer -> Submission
└─ Lasting Draft and Submitstate, not taking over cross-versionfield double writing

Todo 72Old Provider configuration and persistence selection -> current identity
└─ Modified built-in classification, only moved Built-in API KeyCurrent connection converted to old by migration Coding Plan Identity
```

upgrade status rule see [Todo 72](./todo-72-legacy-builtin-provider-and-model-selection-migration.md), including the identity conversion required by Bot one-time import; do not extend the decrease compatible range of this text, and do not restore continuous duplication.

cancel Todo 69's original dual write range, without revoking the already-confirmed upgrade principle: current structure does not add value from the old field when it exists; authentic old records only allow determination Decoder; cannot reliably restore when it is reported or repaired by the user in the respective field.

No changes to the Provider/Model Registry, Account Family, queue, Selection lifecycle or any execution chain. The local and remote calls of the bot continue through the same Repository, and cannot be relayed to the new and old file along the Remote/Bot Bridge.

## 5. Test and acceptance

### 5.1 Bot test is ahead

- Config/State is used to freeze staging representation for input, proving a strict conflict with the file prior to import.
- The first time it was started, it generated v 3, the main Bot data and the correct conversion of the selected selection.
- The current versioncreate, edit, delete Bot, and update Draft/State remained the same after the two old file bytes.
- v 3 does not read the old file add-on when it exists; current v 3 read and write in accordance with current strict Schema.
- Config/State is only one item that has been generated, and the next time you start the import-only missing item, it does not cover the existing item.
- Selection of a single old Bot cannot be converted without dragging other Bot or losing object configuration.
- Even if only one other Provider provides the same model, the old selection is not moved to it; current selection is unchanged when the old thought level conflicts.
- An old file with a freeze staging of strict Reader read is preserved and can be upgraded to get the Bot data.
- Createcurrent space configuration when the old file is missing, without generating old copies.

Only the required read contract for fixed current staging, no multi-version compatible framework, and no reverse restore Bot modifications required.

### 5.2 Is the smallest veriy in other fields

- Repeat the Provider Config test to prove that the old `config.json` has not changed.
- With the staging Off-Peak/Automation Row Reader, verify that the new version representing the old model listing as empty is legible; no precise new selection is required.
- confirmnew SQLite lists old versions of negligible blank columns, and old tables/columns are not destructive deletes.
- For Session, Settings, Subagent, and Wiki, use the representative new fieldinput, verify that the old readentry point will not reject the entire domain; prefer replicate existing tests, only to fill in the boundaries without direct evidence.
- The new test that all new and old model values must be semantics-equivalent is not the Todo target.

### 5.3 Full check

- The bot, services, storage and adaptive layer orientation test is affected.
- `pnpm typecheck`;
- `pnpm lint`;
- This round modifies file format check and `git diff --check`;
- In the temporary directory, run the current version import and modify the Bot -> staging Reader read to freeze the old file folder.

Do not run a destructive roll-back test on the user's real directory, bot account or database in operation. When the old App is not running, the implementation record can only write Reader/storage smoke through, and cannot declare the acceptance of the old App as complete.

## 6. Implementation of the order and completion of the standard

The following is the order of implementation:

1. Check the freezing staging target and join the Bot failuretest.
2. Connect the Todo 72 to the old Provider identity that has been tested, and then implement the Schema, path and one-time Import of the two v 3 files.
3. Close all Bot current read-write boxes and confirm that the old file is unchanged.
4. The minimum regression for the rest of the domain is confirmed without continuous double-write.
5. Update implementation records, rolling back allowing degradation and veriyresult after submission.

For the combined order, see Todo 72: its identity-conversion base was accessed before the first import was received by Bot, with other persistence entry points following it. The 3 is not a file that is not read as an error. 3

The following criteria are met:

- Bot current is used only as v 3 authority, the old file before the upgrade is unchanged, staging is no longer used because the new version fieldreject the entire Bot data.
- Apart from Bot version isolation, no new continuous binary writing and general compatible abstraction is available.
- Current single-way upgraderead was not removed by mistake due to the shortening of the rollback range.
- SQLite physical structure is increasingly compatible.
- All permissible single-line record/reconstructed settings degradation are listed here.
- The test is directed to type, lint, format and difference check; the veriystate is real record.

## 7. This round of code is an evidence index

The following path is used as a benchmark for the freeze-submit at the top of this section, and subsequent reconfigurations result in line changes that do not affect the read contract:

| The field  | Key evidence of path                                                                                                                                          |
| ---------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Provider   | `packages/services/src/model-provider/providerConfigRuntime.ts`; `packages/services/test/providerConfigRuntime.test.ts`                                       |
| Session    | `apps/pixcode-cli/packages/adapters/src/storage/session-store/codecs.ts`; `apps/pixcode-cli/packages/contracts/src/interfaces/session-store.port.ts`          |
| Off-Peak   | Schema, create, rowToTask/list of `packages/services/src/session/offPeakTaskRepo.ts`                                                                          |
| Automation | Schema, create,rowToAutomation/list of `packages/services/src/session/automationRepo.ts`                                                                      |
| Settings   | `packages/shared/src/validationAppSettings.ts`                                                                                                                |
| Subagent   | `packages/services/src/subagents/subagentMarkdown.ts`; `packages/services/src/subagents/subagentsService.ts`                                                  |
| Wiki       | `packages/services/src/repo-wiki/repoWikiStorage.ts`                                                                                                          |
| Bot        | `packages/shared/src/bots.ts`; `packages/services/src/bots/config.ts`; `packages/services/src/bots/repo.ts`; `packages/services/src/bots/storageMigration.ts` |

The following is a list of the most common types of data processing: Bot v 3, one-time import and preservation of old files are achieved; no longer rewrite old state by the Service running it. The roll acceptance is strictly read/file byte boundary, not full old App lab acceptance. [68 72 Implementation of the report](./68-72-implementation-report.md)
