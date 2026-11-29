# Todo 121: Repair the thought level that was missed when filling in the Session selection 0020

> 2026-09-11 has been implemented with additional migration 0022, official runner/storage Reader oriented verify and local review passed, and the entire batch is finally delivered and reviewed and executed. The [Todo109](./todo-109-database-migration-consolidation-and-rollback-readability.md) data migration omission is accepted without modifying the actual user database.

## Problems and targets

0020, where there is no `runtime/model_selection` entry, select the last candidate in message order. The old user message may have `model.variant = max`, but the assistant message behind it is only model. The new `modelSelection` of the result user message keeps the level, and the replenished Session selection has no options; the new version only reads the new Session selection, so restore the next level is empty.

Direct execution of existing 0020 SQL has replicated the results for the custommodel and Coding Plan GLM. The statistics provided by the other party, such as the restoreable 140 clause, are representative of the machine only, not independently verified, and not as a full range of impact or acceptance quantity.

Target: new official migration, only to replenish the level of the missing. After 0020 has been executed, continue using or skip the session that saved selection directly, without seeking to save the entire historystate, without introducing complex history recovery or unnecessary defense.

## The final solution

### 1. An additional migration covers two categories of users

0020, 0021 content and checksum unchanged; no overruns, no changes to accounts would have bypassed validation. The current session library is currently numbered 0021, with additional numbers added after the latest use of the previously confirmed implementation, without prior strengthening to 0022.

```text
Never executed 0020
  → 0020 Fill in the history of the message and save the history of the message
  → The bookkeeping record time of execution T
  → 0021
  → New reform of migration

It has been implemented 0020
  → Jump the already executed migration and keep the original execution time T
  → New reform of migration
```

Read `schema_migration` in `0020_provider_model_selection.time_applied` as T. The existing runner executes the sequence of execution and post-exercise accounts within the same startup transaction, so the first upgrade can also use this time directly without requiring two sets of repair processes.

### 2. The first session after skipping the migration

The following sessions are held in the following sections:

- `session.time_updated > T`: Normal message/content and other write session updatesession activity time.
- `time_updated > T`: Separately saveselection uses `touchSession: false`, and does not update session time, so you must also look at the selection item.

This is conservative screening of existing write time, not building a complete operational audit, not tracking any external modifications or restoring history. It is acceptable to skip part of the session because of the time of other operating updates. 0021 is only a standardized identity, not updated at this time, and should not be misused for user follow-up activities.

### 3. For uninitiated sessions, only replenish the following conditions:

1. The type of entry is `runtime/model_selection`, the ID is the standard `sessionId:runtime-model-selection`.
2. Entries data: `providerId`, `modelId`, `thoughtLevel` are not old-fashioned; the new `modelSelection` has a valid Provider/Model identity, and `options` members are not present. There are options (including empty objects, explicit null or other values) and explicit empty selection is not covered.
3. `sequence desc, time_created desc, rowid desc`) takes the same Session ** last role = user message**; first select the last one and then check if its `modelSelection.options.reasoningLevel` is a non-empty string. The newly created empty selection cannot be filtered out before the level message is generated. 0020
4. The new `modelSelection` read the user's identity and level directly from the user. 0020 has converted the old `model.variant`, no longer adding the old field fallback.
5. The user message identity is the same as the entry identity after the existing freeze-free migration rule is specified: the official GLM size rule that includes the Provider name change and 0021 limitation; the size of any Provider/model is not ignored, no queryaccount, rights, real-time directory or Registry.

Only the new `data.modelSelection.options.reasoningLevel` is compatible with the user's message record, retaining the level value of the user's message record, without renaming semantics using the newlevel. The last user, no level, bad data, etc. jumped directly from the unqualified.

Do not use parent ID reasoning, do not rebuild Guide/Fork/Cutmode history, do not run candidate expressions to 0020 as a history query, do not read the old field back when new is running.

### 4. Data and the Boundary of Realizing

- Only modify the above location of the session library target `session_entry.data`; no changes to model identity, other options, old field, historyymessage, font, task or any activity time.
- Start migration runner, transaction and ledger along existing migration runner. The repair success is recorded only once; the reboot is not re-run.
- Converted rules are frozen at the migration boundary, cannot refer to version changes in Resolver/directory implementations; keep SQL concise, and do not expand the migration framework.
- The session restore, registry, UI is unchanged. The supreme principle of Todo 109 is that rolling back or upgrading after rolling back allows model selection to fail, but the session/task must be open and cannot be opened due to the absence of a new fieldreportexception.
- Tests are not performed in the original user database, and the old checksum validation failure is not an exception to the rule.

## Acceptance and review

- [ ] First upgrade: real old-form user with max, assistant, no variant, no selection entry, then run 0020 / 0021 / new migration restore max; cover custommodel and Coding Plan GLM.
- [ ] 0020: Reserved original account time, unused replenishment session repairable; confirm not to run 0020 again.
- [ ] After migration, new message/updatesession, and save selection only but not update Session time, both situations are skipped; cover subsequent non-level re-selection, clear the space and create a new session.
- [ ] The old Provider identity corresponds to the official GLM size of the freeze rule; different Provider/model does not borrow level, and third-party model does not do any size of the type.
- [ ] The last user is unlevel or clear-space selection, even if the previous user had max, and it is not corrected; there are options, old flat selection entries, illegal JSON/identity, unblocked content readings.
- [ ] Just add the targetfield: the old value, message, and all the time of activity assert remained unchanged; restarted without running again, checksum remained unchanged, and failureuretransaction left no partial correction.
- [ ] Verifystorage Reader/Session cold restore reads the replay level; check the rewrite and re-upgrade content according to the Todo 109 standard, without field exception, and do not accept disk success as the restore link.
- [ ] The batch performs the relevant tests, type checks, lint and complete review; not repeat full regression for each small item. Verify the two categories of users, skip the range, Selection/Provider abstract and close all entries.

## The beginning of the investigation

- `apps/pixcode-cli/packages/adapters/src/storage/session-store/migrations/0020-provider-model-selection.ts`
- `apps/pixcode-cli/packages/adapters/src/storage/session-store/migrations/0021-official-glm-selection.ts`
- `apps/pixcode-cli/packages/adapters/src/storage/session-store/migration-runner.ts`
- `apps/pixcode-cli/packages/adapters/src/storage/session-store/repositories/session-entries.ts`
- `apps/pixcode-cli/packages/adapters/src/storage/session-store/repositories/messages.ts`
- `apps/pixcode-cli/packages/bootstrap/src/app/session-store.ts`
- `apps/pixcode-cli/packages/adapters/tests/provider-database-migration.test.ts`

The memory probe only shows the problem and the direction of the screening: first/moved instances are selected; follow-up message, follow-up change, different model, already level, end user, non-level, user clear space selection are all skipped. This is not a formal restoration of realization or complete proof of regression.

## Implementation and review of this round

- The latest confirm numbering is 0021, with the addition of `0022_backfilled_session_reasoning`, without changing the 0020 / 0021 SQL,checksum or activity time, without adding tables/columns.
- 19 is a real temporary SQLite/boot runner case, fixing the previous default; after fixing it, it matches the original migration, official GLM migration batch ** 3 file / 29 tests passed** Includes the first three upgrades: unmoved, updated/re-selected, empty options/null, old flat, unmatched/third party size, final user, empty/missing level, bad JSON, bad identity/non-standard entries, failure, full roll back and retry, restart unable to run.
- storage official Reader readnewlevel and original session title/message; message, Session, old accounts and selection items are unchanged by time. The original migrationregressioncontinueverify scroll back and upgrade when a new field is missing. It does not operate a real user library, and does not claim full acceptance of real desktop/mobile devices.
- SQL review: First selection final user again checklevel, no more than the new empty selection; only reference its new field; freeze the identity sheet with 0020 / 0021 control, no real-time Registry/account dependence; there are options unwrite, no attempt to modify the continuous session used.
- Root typecheck, Adapter typecheck and architectural access blocks are passed; new 0022 file separately lint is passed, Adapter full-size lint is blocked by multiple max-lines errors and cannot be considered as all-green. The final regression and delivery record for the batch is [Execution of accounts](./provider-stabilization-20260911-execution.md).
