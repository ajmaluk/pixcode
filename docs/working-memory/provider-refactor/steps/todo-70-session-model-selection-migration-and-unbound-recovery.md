# Todo 70: Session Model Selection migration and unbindingrestore

> verify attribution update (((2026-09-09): This article is about the remaining default/failure/manual promotion uniform transfer of [Todo102](todo-102-verification-debt-closeout.md), close to the independent verify sequence in this article; history evidence is preserved, transfer does not represent test approval.

> state: Complete implementation with phase acceptance (2026-09-04)
>
> Source: Provider reconstructed storage before the session restorefailure reset
>
> Execution order: First complete the identity transformation base of Todo 72, then connect to the storage border of Todo 69; then implement this article, and finally connect Todo 71. The Todo 69 code does not follow the practical rolling boundaries of the dual-write code, and does not rely on the old field rewriting encoder.

## 1. The problem is

When you restore the storage session, the following may occur:

- The old structure remains;
- The new structure lacks the `reasoningLevel`;
- The Provider, Model or Reasoning that has been saved no longer exists;
- The new field is the same, but different.

The currentrestore link would assign this type of incomplete Selection to a strict ModelFactory prematurely, which would prevent Session history content from being opened, such as:

```text
Reasoning level is required for provider/model
```

This is not a model request failure, but rather a session restore that is not separate from the execution of modelbinding.

## 2. Target

The book Todo only does two things:

1. The old Session migrates as much as possible to the current Model Selection at the persistenceread boundary; does not bulk rewrites history, does not rewrite new old field duplicates for degradation;
2. Session restore new fields after readmigration only. The information that can be identified is restored to normal, and the information that cannot be identified remains unbinding, but cannot be prevented from viewing Session open and history.

Todo is solely responsible for upgraderead and restore of the Session, not copying the upgrade logic of other domains. The Todo 69 has narrowed its scope to the physical compatible boundaries of degraded rollback, and the only current production change is the Bot Config/State file isolation; it no longer commits to continuous duplication in all domains, nor can it be considered that upgrademigration in all other domains has been completed.

The old Provider identity conversion unit used the [Todo 72](./todo-72-legacy-builtin-provider-and-model-selection-migration.md). The dynamic status of the old Coding Plan allows the conversion of the individual/team connection selected by the same Family current at the time of migration; this is an upgraderule of the old structure, not an Account-first withdrawal after the current Selection is invalid. The only Decoder responsible for Session is unbindingrestore, no new parallel conversion entry point, and no old field fixes to existing current structures.

## Common principles of the 2.1

The following principles are followed by Todo and Todo 69:

1. The data is as old as possible;
2. Old raw data does not perform destructive batch cleanup, but does not continue to generate old fields; rollback degradation is accepted by Todo 69;
3. CurrentRestore only recognizes new fields;
4. The missing values that can be identified are directly matched;
5. The following is a list of the official languages of the Republic of Kazakhstan.
6. Do not automatically replace default selection; model or Reasoning does not bounce when left blank, expressed by controlled idle;
7. The session cannot be opened because of the corruption of the model selection data.

The first is that the behavior of the person is not the same as the behavior of the other person.

- **Migration**: Mechanical transportation is the same value when the old field can match the new field one by one;
- **Fixed**: Direct write when the new field can be determined solely by the same persistence fact;
- ** Replacement**: The default value has been deleted and the system is changed to another Model, Provider or Reasoning.

The migration and certainty matches do not change user selection. The current plan does not automatically replace the failed Model/Provider/Reasoning, but remains unbinding and awaits user selection, not triggering a default prompt. Configured Default, modelruledefault values, `values[0]`, `values.at(-1)`, list headings and historyymessage cannot be defined as a string of missing values.

```text
Old Session Persistence data
        |
        v
Persistenceread the border
├─ The real old structure ------> Transformed to current Model Selection
└─ Current structure ----> Only current structure
        |
        v
Session restore
├─ Selection Complete and legal ------> binding execution Model
└─ Selection Missing or ineffective ------> Keep unbinding and open normally Session
                                      |
                                      v
                              Re-selection of users and re-binding
```

## 3. One-way storagemigration and currentwrite

### 3.1 Read Priorities

- Readcurrentfield only when there is a current Model Selection;
- No longer use the old `thoughtLevel`, old messagefield, restore prompt or other bypass to add current Selection;
- Only when there is no current structure in the data, and it can be clearly determined that the old session is the same, does the compatible decoder read the old field and convert it;
- The old field can determine the correct conversion of the expressed Provider, Model and Reasoning; information without the old structure remains missing, unguided.

The current structure of the `modelSelection` field cannot be judged by the presence of `builtin:*` fields: the older version may have written the field, but it uses the clear old `thoughtLevel` identity. This type of data is converted to an older format/reserve identity based data by Todo 72 at the upgrade boundary, and then restore by currentselection. The currentfield priority remains: to convert its own identifiable identity without modifying it from the old field next to it; the normal unknown ID or Registry cannot be temporarily unavailable and cannot be considered as an old data base.

The old field only provides upgrade input in the actual old record decoder, not a second fact source for currententrestore logic. The old field that is already in the original storage does not require batch deletion, but the current version must ignore the old field once it sees the current structure, even if the current structure itself is not complete.

### 3.2 Writerule

Currentwritecontinue is the only boundary of the Session Store:

- The current Model Selection is the authority field.
- Only write the current structure, without deriving the old message alias or the old `thoughtLevel` from it in reverse;
- The object in the field that the current decoder returns does not reveal the old aliases;
- The Chinese annotation for the single-directional Decoder describes the old structure source and currentfield priority rule; no new reversal Encoder or general compatible abstract.

No new database table migration, no batch rewriting of the entire history Session. Historymessage is a gradual migration of read and subsequent normal writing. However, if the current Session selection succeeds in converting the dynamic identity of the old Coding Plan, the new identity must be fixed in the current restore by the existing saveentry point, unless the user sends a message again; Reasoning cannot determine whether it remains empty. Just write currentselection, do not change the history request identity, do not rewrite the old field. write front-end existingserialisation/concurrency protection, cannot cover selection of user new save during restore; writefailure cannot reportmigration has been completed, nor can it therefore prevent historyopen. failure is not the same as the existing storageerrorlog/feedback processing, with the left-over bounce prompting the error is not the same as the left-over error.

Storage access uses a narrowed `migrateLegacyModelSelection` operation: Adapter identifies the original old structure, identity conversion by the caller injecting and repeating the rule of 72, Adapter does not read accountfile or guess Registry order. Read the candidate first, and then async the identity conversion result; re-verify the candidate and currentselection in the writeetransaction, and abandon the old result if changes have occurred. existing current entry (including incomplete data) prioritized over historyymessage. Only if there is no current entry and the most recent selection is in the old structure is allowed to import from the old message. After success save for existing currentselection entry, no changes to the message and session activity time.

The protocol host returns the current ID of the previous Provider, `session/resolveLegacyModelProvider`, which was only used for upgrades, and input is `sessionId/providerId`, not credential. requestbinding generates its Workspace CLI/Host connection; the Host uses its own account connection in Environment to interpret the old Coding Plan, not relaying to the preferred parsing chain of the desktop UI. Standalone can still be converted to static old identity without an account host, while the dynamic Coding Plan remains unbinding. This is not a Provider Interface that can be used for normal execution: only real old structure imports are called, and no more calls are made after a new entry is fixed. Do not change the subscription, owner route or queue of Desktop continuous / Mobile replayable, or allow the phone to reboot the host.

## 4. Session restore behavior

### 4.1 Is complete and legal

Provider, Model and Reasoning are still legal, while restore and binding execute Model.

### 4.2 Reasoning Missing or ineffective

The Provider/Model identity remains valid, but Selection is considered unfinished:

- The `reasoningLevel` which is still valid shall not be modified except for the elimination of the missing or no longer belonging to the current `values`; `providerId/modelId`
- `values[0]`, `values.at(-1)` or Configured Default automatic selectionlevel are not used;
- The previously unread field or history message guess level;
- Session is normally open;
- UI display model selection not yet completed, and users can continue to execute after re-selection Reasoning.

### 4.3 Provider or Model Failed

The following is a list of the most common types of non-binding resorsements:

- Not automatically replace the first model, configured default or other candidate of the Account Provider;
- Remove execution binding that is not resolvable;
- The session is open and retains its full history.
- The user can continue the re-selectioncurrent with the model.

Reasoning Failure and Provider/Model Failure are not two restore systems. The only difference is that the former can still retain model status, while the latter cannot be binding either. Both use the same Selection validator and controller vacuum rule, but must maintain this level difference, and cannot complete the entire Selection vacuum or switch to another Provider/Model due to Reasoning failure.

Historyrestore is now a separate entity from the Todo 71's active Draft, and no longer distinguishes between the two invalid return policies. model or Reasoning Do not play Toast, dialog or additional default banners when left blank, do not maintain the corresponding notification to re-state; the user fills in the full backcontinue with the selection control. Cancel is the removal of blank prompt, not the cancellation of normal error feedback for actual execution, submission or storage failure.

### 4.4 Unbinding is not equal to half-finished product Model

Unfinished Selection is not allowed in ModelFactory:

```text
Session historyrestore
        |
        +--> It can be done independently, without requiring existence Active Model
        |
        `--> The user starts the next execution
                  |
                  +-- Selection Full --> create Active Model
                  `-- Selection Unbinding -> Requires the user to complete selection
```

The problem cannot be solved by loosening ModelFactory, restoring Runtime fallback, or building a Reasoning-lacking Active Model.

### 4.5 The specific representation of unbinding zinc is associated with the state

Unbounded aluminum is not a new persistence format, nor is it a semi-finished Active Model. It only describes the Session history that has been restored, but no current one can be given to the full Selection of ModelFactory:

```text
Session Opened successfully
├─ The story is restored.
└─ Execute binding
   ├─ Selection Fully effective ------> Runtime Holding the whole Session Selection
   ├─ Reasoning The lack of/Failed ----> Keeping Provider/Model The Composer Repaired
   `─ Provider/Model Failed ----> Runtime Not yet Session Selection
```

The specific restrictions:

- persistence Decoder continue returns the current Selection candidate it can determine to restore; not new `unbound: true` database field of a class;
- Only the full Selection with current `ModelSelectionView` validation can write Session Selection for Runtime and allow to create Active Model.
- When Reasoning is missing or fails, the restoreresult retains the `providerId/modelId` that is still valid, and only clears the `reasoningLevel` as a Composer's pending correction selection; Runtime cannot bind it in advance to an executable Model;
- When the Provider/Model fails, Runtime and the Composer executable Selection are both empty; the original identity is only used for diagnostic logs and cannot continue as request routing;
- The default level is recalculated by the restore according to the latest Registry, allowing the UI to present the corresponding null state by means of existing restoreeresult; no default notification is triggered, and a potentially outdated `selectionIssue` is not persisted;
- UI display history is not dependent on Selection. After the user has re-selected the full Provider/Model/Reasoning, the session selection is updated and restore is executed.

The implementation can be expressed using existing optional fields and restoreresults in the above state without adding public `UnboundSelection`,Execution Binding or another set of model DTOs.

When landing, Runtime's Session Selection allows missing, and executes the entry point by calling the strict ModelFactory before rejecting missing selection. The model source field of historymessage also allows for missing: old data may not have been sourced, and the synthetic timeline produced by restore may not have been executed model request. The default model is not a fake source to meet the message type; the actual model output is still from the current Active Model record source.

## 5. The boundaries of existing behavior

- The newly created Session and the user normal selection modules still generate the full Selection as per the official selection rule; this Todo does not change the default level rule;
- The support for requestcontinue, such as connectiontest, title generation, Git, etc., is `values[0]` as specified by Todo 67, and is not associated with Session restore storage.
- Active Model is frozen after creation; Registry update does not modify the already running Turn;
- The session mode, message content, Compact, queue and toolrestore are not included in this model selection fix;
- Todo 69 has decided that Session, shutdown and automation cannot continue to double-write; this Todo keeps the order to the old Session Decoder and does not restore the degraded write logic.

## 6. Test is ahead

First, fix the following failure scenarios and then modify the production code:

1. Only the Session containing the old field can be converted by the Decoder to the current Model Selection;
2. The currentfield is only valid when the new old field is present and the old field cannot be added or overridden;
3. The value of the one-to-one correspondence in the old structure is not determined by mechanical migration, and the field is not known;
4. Current Selection When Reasoning is missing, the Session can be opened, the history is complete, the Provider/Model remains unchanged, and the execution remains unbinding;
5. Current Reasoning is empty only when the current Reasoning is not in the `values` model, the Provider/Model remains unchanged and awaits re-selection by the user;
6. When the Provider or Model is no longer available, the Session can be opened without automatically switching to other models.
7. After completing the model with the Reasoning selection, users can create Active Model and continue conversations.
8. Unbindingstate and failure causes not write new persistence facts; after Registry restore reopens Session will be revalidated according to the latest View;
9. Current complete Selection cold restore, reconnect, Fork and continue execute without regression;
10. Current rewrites using current structure only, without new old message names; valid only with old record Decoder continue, in line with the non-dual writing boundary of Todo 69.
11. model/Reasoning: Leave a blank prompt; not automatically deactivated by default after deleting pages or restarting to Composer.
12. The old version already exists in `modelSelection` but is normally converted when the old built-in identity is cleared; current unknown identity does not trigger the guess, and the sidewalk old field does not add value.
13. After the first time following the personal connection migration, no message is sent to close; switching Team again open still reads the fixed personal identity (if not available, it remains empty); not relocating to Team; writefailure and newcurrency selection will not be misrecorded as successful or covered by old results.

E 2 E:open Selection has been deleted during the interaction with the Desktop. Session, view history, re-mode and continue sending.

## 7. Implemented in order

1. Decoder and coding entry points for all current/old Model Selection in the Audit Session;
2. The currentfield is prioritized by the test fixed to the storage boundary of the migration of the actual old structure;
3. Deactivate the session history and execute Model create.
4. Reasoning failure, Reasoning failure, Provider/Model failure for the same nonbinding restoresemantics;
5. The deleterestore link is a side path to current Selection from old fields, messages or other prompting.
6. verify that users can continue to perform and maintain correctly after re-selection;
7. The combined Todo 69 check does not misspell the old field and does not destroy the old Session's one-way upgrade entry point;
8. Run a directed test, E 2 E, `pnpm typecheck`, `pnpm lint` and `git diff --check`;
9. Create an implementation record, list the side paths of actual delete, retain the compatible entry point and verify the actual result.

## 8. Finished the standard

- Any missing or invalidated Model Selection will not prevent Session open and history viewing;
- currentrestore logic consumes only current Model Selection, not redeveloping the old field as a fact source;
- The real old Session can still be accessed through the only storage Decoder migration;
- The system will not silently replace user selection Model or Reasoning;
- The default model is not automatically filled in, and remains blank after the default is given to the Todo 71;
- Unbinding Selection will not enter the strict ModelFactory;
- The user can continue the original session after selection.
- The practical rolling capability of the Todo 69 remains in place;
- The test, type check, Lint, difference check and related E 2 E all passed.
