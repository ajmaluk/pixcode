# Todo 89: Provider settingswriterule and editdraft

> verify attribution update (((2026-09-09): This article is about the remaining default/failure/manual promotion uniform transfer of [Todo102](todo-102-verification-debt-closeout.md), close to the independent verify sequence in this article; history evidence is preserved, transfer does not represent test approval.

> state: Developed and verified this round, 2026-09-08. The remote control/SSH test and the new pending case artificial classification are not considered to have been passed, see final record.
>
> The date is 2026-09-08. The main lines of review: `483e51c8459646f07236cbb7181c8d0d151c5430`, `provider-refactor-e2e-recovery`.
>
> The user requested not only to fix the account provider and add model failure, but also to completely sort out this messy piece of code with the saverule.

## 1. Target and scope

Add, edit, activate, rename, delete and sort the members that follow the corresponding attribution to the writing rule. The operation result cannot depend on whether the user has dragged a model before.

This project accepts the absence of Todo 88 R 08 / R 10, and does not re-create the migration, account rights, Selection, or request execution architecture. Maintain the existing `provider_config.json` structure, without increasing data migration, and without requiring users to delete configuration files.

The level of the settings page is displayed, drafted, validated, submitted and Personal persistence. It's not just changing a faulty branch, or rewriting the entire Provider module.

According to:

- [Provider settings page](../design/registry/settings.md).
- [Model Members and Activated](../design/registry/model-membership-and-enablement.md).
- [Todo 88](todo-88-provider-audit-regression-repair.md).

## 2. Questions and evidence have been confirmed

| Number of the number | The Problem                                                                                                                                          | Current evidence                                                                                                                                                                            | Priorities                        |
| -------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | --------------------------------- |
| W01                  | When there is no Personal Provider record, the Account Provider adds model failure for the first time; it can only be added after drag createrecord. | `config-service.ts` memory recovery; edit, activate, write model configuration separately, but do not undo the added failures                                                               | High                              |
| W02                  | Add the model to the order of the member list, and delete the already-ordered order                                                                  | Account and Custom Provider both reproduce `[B,A]` with C added to become `[A,B,C]`                                                                                                         | High                              |
| W03                  | The View update generates a new model object, covering the modeleditdraft in open                                                                    | DOM Retrieved: input 123456, returns to 200000 after refresh of the equivalent object                                                                                                       | High                              |
| W04                  | When some of the model properties are missing, the entire line edit, activate, deleteentry point disappears.                                         | DOM Restore: Only model names and error information remain after the context window is missing                                                                                              | High                              |
| W05                  | Custom Provider removes static headers when the form rebuilds the api; unedited may also be deemed to need to save                                   | Form conversion and configuration service memory recovery; current built-in configuration and checked Air configuration undiscovery users, not claiming to have affected the actual account | Secondary, but this item is fixed |

The 5 single test file has previously been approved for 110, but does not meet these prerequisites. The temporary testverify W 03 / W 04 has been removed; formal implementation must be supplemented by long-term maintenance regressiontest. The results of these diagnoses are not considered by the Electron E 2 XXZ E through evidence.

## 3. The only known and preserved source of fact

```text
Built-in / Template / Account The facts + Personal configuration
                      |
                      v
             Host The consistent configurations snapshot
                      |
          +-----------+--------------+
          |                          |
          v                          v
     Settings View            Members and sources
     Show, editdraft             This is a validation write
          |                          |
          +---- User Submit operation ---------+
                                     v
                          Provider Config Service
                          Personal The Atomic Energy Commission
                                     |
                                     v
                         refreshsnapshot -> Return to Saveresult
```

- The Provider exists, not necessarily in the Personal file. When there is no user coverage, there is no Personal record, which is a legal and normal state.
- `providers[providerId]` save Provider-level personal configuration, including individual new members `modelIds` and order `modelOrder`.
- `modelConfigRules` save the personal configuration of a model. editmodel should not create a useless Provider record by accident.
- Members are present with the source and take a configuration resolution snapshot, can't just check and execute the Registry, and can't return to the static list while writing. The account dynamics are also clear facts, not good at replenishing static members.
- Config Service only receives Facade's credible read-only member facts; it does not have a network account and does not rely on Runtime specific implementation. Renderer does not submit a self-falsifiable membership declaration.
- Reuse already has `ProviderModelMembership`, each Provider writequeue with the Warehouse Atom Update, without adding a second member analyzer or another set of savequeues.

## 4. Writerule

### 4.1 Unified Processing can be written by Provider rather than by overriding objects

In the Config Service, the Provider presence, Personal record is obtained, and allows for the creation of a scant coverage judgment, which allows for the repetition of the operations of the Provider field.

When an embedded/account provider is legitimately present but lacks Personal record, additions or sorting can be done on demand to create scant coverage; the entire Effective Config cannot be copied, nor can account dynamic member, credential and connection information be converted into personal configuration.

If the Personal Provider of the custom/template instance has been deleted, the delayed operation must fail and cannot be resurrected using this rule. Members' snapshots and personal revision checks are kept at the actual submit boundary and cannot be checked only at the click button.

### 4.2 Each operation changes only its own content

| Operations              | Atomic modified content                                                                         | It shouldn't happen.                                                              |
| ----------------------- | ----------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------- |
| Adding a personal model | Personal model IDs, current order add new members, model initial configuration and enabled=true | Requires first order; resets old order; copies account members                    |
| edit model already      | The model's personal configuration and follow-up pattern                                        | Rewrite member lists or other model configurations                                |
| Model shutdown          | The model enabled the leaves                                                                    | Returns the entire old configuration to cover other edits; changes follow pattern |
| Tractor sequence        | modelOrder                                                                                      | Listing of successor members as individual members; change of initiation          |
| Renamed personal model  | Individual member ID, sequence reference, identity of the same model configuration              | Renamed successor members; lost mode or other configuration                       |
| delete personal model   | Individual members, sequence reference and corresponding configuration                          | delete successor members; delete other model configuration                        |
| edit Provider field     | The field that has been clearly modified                                                        | Remove unmanaged header content from the table; materialising inheritance values  |

Priority to replicating existing field operations, only extract the true shared rule; no new general CRUD framework or arbitrary JSON Patch interface. Enabling the use of narrow semantics is recommended, enabled in the transaction based on the latest configuration update, to avoid borrowing the full modeldialogsave. When implementing synccheck, all the callers can't behave differently in the same way as the new and the old.

Sequencing repeats of `owned-order.ts` semantics: Unsequenced new heirs are in the front, retaining users in the valid sequence, and unsequited individual members are in the back. The relative order of the previous members added after the original members has remained unchanged, with new individual members added. The rules for re-inheriting, member protection and renaming are not the same.

Provider forms are submitted on the basis of Personal Draft, keeping the untouched field; theapi sub-objects cannot lose headers simply by rebuilding the type/base URL in the UI. The entire Effective Config is not required to save the bottom of the screen. Save is not generated when there is no actual edit.

## 5. Draft and errorrestore

```text
openmodeldialog -> Capture the Model Draft + Baseline revision
                    |
       +------------+------------------+
       |                               |
The outside View refresh                     Edit by user
The updatelist facts                       Just change the draft.
Draft not covered by Open                      |
                                  clicksave
                                       |
                     +-----------------+----------------+
                     |                                  |
                  submitsuccess                         validation/Conflicts of version
                  End this edit                     Keep the draft and explain why
```

- dialog is open/close and model identity managementeditlifecycle, without changing model object reference as a reset condition.
- Save has already been validated with revision. The expired draft must not silently cover the latest configuration, nor automatically reset or merge user input in the background. The user is clearly operated when reloading is required; this wheel does not introduce complex field-by-field automatic conflict merges.
- The Provider line automatic save and modeldialog explicit save keep the boundaries different; follow the recommended switch and only change the dialog draft, clicksave only persistence.
- Configuration incomplete is not the same as not being able to edit. The settings page retains the model line and the appropriate repair controls; the missing input security display is empty and the repaired save normal.
- The successor model cannot change the ID or delete it; the individual model can be deleted even if it is incomplete. enable incomplete model does not allow it to bypass Registry validation into executable collection.
- failure retains user input; atomic operation failure does not leave the other half of member, order or model configuration. The optimistic list is ultimately consistent with the Host result.

## 6: Impact and implementation points

| Entry point/relationship                                          | Shared realization and owners                                         | The focus of this check                                                                       |
| ----------------------------------------------------------------- | --------------------------------------------------------------------- | --------------------------------------------------------------------------------------------- |
| Provider field tables                                             | `ProviderDraftSave.ts`, `providerPersonalSave.ts`; card holding draft | Part fieldsave, not missing editing configuration                                             |
| Added/edit/activated                                              | `InlineEditableProviderCard.tsx`, `ProviderFormControls.tsx`          | The following is a list of the most common types of error:                                    |
| Model line and trailers                                           | `ProviderCardSections.tsx`, existing optimistic ranking hook          | Incomplete model can be repaired; ordering is not required by adding reset                    |
| All settings are operated, check                                  | `packages/provider/src/facades.ts`, `config-service.ts`               | The fact that the members are credible, the serial boundaries, the atomic submission          |
| The inheritance of configuration and execution must be maintained | Configuration analysis, account snapshot, and registry                | Settings can be edited separately from executable availability; no replicate succession layer |
| Check the downstream model selection                              | The current Selection View update link                                | Save refresh after normal, without changing its selection restore or defaultlevelrule         |
| Multipurpose and remote, condition check                          | Target Host for the same settings service, public UI                  | The user can use the mobile phone to set up and operate the device.                           |
| Session flow, only invariantcheck                                 | desktop continuous / web replayable                                   | This item does not change Session protocol, queue, reconnection or remote sending sync        |

This time, it is not possible to use codegraph, use precise search and call-chain reading, and go back to Facade, Config Service, Personal write and View. The old `modelProviderServiceStorage.ts` seed in the relationship chart has been updated to the current `NodePersonalProviderConfigRepository` and is complemented by the Facade/Config Service; not restore the old Service according to the old chart.

## 7. Regression planning and cuts

The following cases of existing product semantics are included in this item; see section 8 for actual evidence and unverify boundaries, without pretending to have executed the entire combination of the plan.

| case   | Preposition and operation                                                                               | The result must be observed                                                                                         | The evidence layer                           |
| ------ | ------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------- | -------------------------------------------- |
| W89-01 | Account Provider without Personal record, directly adding model; also prior to edit/activate and adding | Both sequences are successful; only create the coverage required, not copy the account model                        | Configuration service + Electron             |
| W89-02 | A, B, C, and C are added after the row B; account, template, custom                                     | B,A,C;save, reopen and restart consistent                                                                           | Configuration service + Electron             |
| W89-03 | Account Returns members from static lists, edit and sort                                                | Normal save; successor members still cannot be deleted/modified ID; repeated additions are rejected                 | Facade + UI                                  |
| W89-04 | Opendialogedit, push the equation view and real external changes                                        | The draft is not lost; expired save does not cover external changes, and the post-error draft is still in           | DOM + Electron represented                   |
| W89-05 | Personal/inheritance model with a lack of attributes                                                    | can open and repair; individual can delete, inheritance cannot be deleted; unrepaired cannot be an executable model | DOM + Registry + Electron representatives    |
| W89-06 | Custom Provider has headers, no editing, renaming, and changing the Base URL.                           | No edit can save; other edit retains headers; inheritance field is not materialized                                 | Form + configuration service                 |
| W89-07 | concurrency activation and configurationedit; model is in fixed/follow mode                             | Only modify their respective fields, enabled and non-contaminated with the pattern                                  | Facade/configuration services                |
| W89-08 | Member snapshot expired, model/provider deleted, re-added, warehousewritefailure                        | Clear failure and not resurrected, partly write;page without false success                                          | Service failure test + DOM                   |
| W89-09 | Use the settings of the target environment to save Service, check another environment                   | Only modify the target; share UI on a narrow screen                                                                 | Test + Multi-point smoking service isolation |

Cutting base: Individual/Team/Start replicates the same Account member algorithm, not a brand-wide combination; retains at least two representatives of the normal Account and Start dynamic members. Off-Peak hidden does not add a normal settings entry point, only checkhiderule remains unchanged. The profound theme, Middle English and narrow screen representatives, do not make the whole of the disc with each Provider. Real account rights, migration, sending sync, Session restore are not the test target for this new E 2 E.

E 2 E pre-update corresponding catalog/matrix, maintaining pending, independent fixture and actual operating assert according to `e2e-case-lifecycle`; no real user data or credential is used. The history statement of catalog replenishment, default level, etc. in the old test documentation cannot be directly considered as a contract. The MacBook Pro runs the actual Electron; it cannot replace the desktop with DOM tests by concluding, nor can it assert large amounts of CSS for these regressions.

## 8. Execution phase and review record

| Stage | Delivery                                                        | State/ Evidence                                                                                                                    |
| ----- | --------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------- |
| 1     | Spec with W 01 05 Red/green regression                          | Completed; subsequent supplementation of evidence of actual failure of W 06 09                                                     |
| 2     | Config Service writerule, member operation, sorting and Facade  | Complete; scant coverage create as requested; activate only update enabled; validations snapshot/revision within transaction       |
| 3     | Provider field, modeledittransaction, repair of controls        | Finished; fixed open draft; failure retained; list read-only Host View, retaining existing drag pending order                      |
| 4     | Electron, multi-end/environment check, failure path             | Complete; Pro 3 file with no final diagnostic code; 12 item passed through; 1 SSH skip; and previously Start run back separately 4 |
| 5     | Documentation, matrix coverage, diagrams, review and submission | Complete; file-by-file differences and write/draftlifecycle review, this record and the implementation of the same submission      |

### 8.1 Implementing the related issues of discovery and correction in China

| Number of the number | Rooting and Repair                                                                                                | Evidence                                                                                                                                                    |
| -------------------- | ----------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------- |
| W06                  | Account/Pre-set details Leaked installation delete playback, delete only UI; Unified details operate installation | After the first time Pro added delete the read disk assertfailure; verify true delete after re-routing                                                      |
| W07                  | Local member copies are delayed until save/failure rolls over; newdialog does not wait for write to close         | DOM delayed external new during failure, added failure retained input, removed repeated member state                                                        |
| W08                  | Start quotarefresh temporarily becomes checking and unloads the edit area of the confirmed available account      | Pro filerefresh is actually replicated; with Account confirmed state keep the edit zone, quota cardcontinue independent refresh; 200 plan shows test passes |
| W09                  | Draft in open for the same model of different providers                                                           | DOM Red/Green; edit subtrees separated by Provider identity                                                                                                 |
| W10                  | Esc close and reopen when save is not over, old save backpack close new draft                                     | DOM is passed after previous failure; adding edit prevents closing during save, and sync ref prevents repeat submission                                     |

### 8.2 Automatic Verify and Accept by Item

2026-09-08 local:

- The 27 single-metric file, 541 items are passed by: `packages/provider/test`, `packages/provider-node/test`, `providerRuntime`, `providerFacadeServices`, `modelProviderDraftSave`, `modelProviderModelRowEditor`, `providerSettingsFormBoundary`, `modelProviderCodingPlan`.
- The `pnpm typecheck`, `pnpm exec tsc --noEmit -p packages/desktop/tsconfig.e2e.json` were passed.
- `pnpm lint`: 0 errors, 40 articles have warnings as well.
- Chart: 336 single node, 672 line; 4 line has both the same horizontal and baseline edges. This item is updatesettingssave/persistence seed, not extended and is not related to the chart content.

| case      | Acceptance of evidence                                                                                                                                | The border                                                                                                                    |
| --------- | ----------------------------------------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------- |
| W89-01/02 | ConfigService Rootless record add, disable and add, Account/template/custom ordering, Electron Dynamic Account first add, add after ordering          | file and reopen listverify; not restarting the process for each Provider                                                      |
| W89-03    | Facade Dynamic Member Integration; Electron edit, sort, delete individual members and read the disc                                                   | Succession models do not get ID change or delete permission                                                                   |
| W89-04    | DOM equivalent View/real changes, version conflicts, canceled reopening; Electron external files refresh                                              | Addition of Start quota temporary refresh and model of the same name across providers                                         |
| W89-05    | DOM missing properties/value gaps, fix controls, edit, activate, delete after electron has repaired the personal model                                | Registry can execute full validation unchanged                                                                                |
| W89-06    | The form is not edited, renamed, address changed, default default value of the default display; service savegression                                  | No real-world accounts that rely on static headers; no additional model requests                                              |
| W89-07/08 | Facade concurrency/revision/member fails; DOM delay failure; add reservation drafts; Electron repeat adds file after rejection without repeat         | The obvious dialogsavefailure is in the original draftretry only, without external notification to open the separate save     |
| W89-09    | Settings Service Waiting for target ready After that, select the target Facade; UI polish for Middle English, deep-short subject, 390 × 844 viewpoint | Remote control and SSH Host not tested; SSH case without target configuration skipped. Unmodified continuous/replayable links |

concurrencytest Clear coverage: complete draft before save and reset, both parties modify reservations; old revision draftreject coverage after reset; member changes rejects submit during queue; deleted Provider not resurrected.

The new `provider-settings-write-recovery.test.ts` maintains manual-review/pending, running is not the same as manual auditing or promotion to official access. The expanded Start case uses the already dynamic model management scenario, without adding to the actual model request.

The last Electron proof is the MacBook Pro, isolated workspace `/Users/dev/pixcode-todo88-pro-e2e`:

- The command of the entire group: `PIXCODE_E2E_MANUAL_REVIEW=1 PIXCODE_E2E_SKIP_AGENT_BUILD=1 pnpm --filter @pixcode/desktop exec wdio run wdio.conf.ts --spec./test/e2e/start-plan-manual-claim-experience.test.ts --spec./test/e2e/settings/manual-review/pending/provider-settings-write-recovery.test.ts --spec./test/e2e/settings/general/settings-ui-polish.test.ts`.
- The final report: `packages/desktop/.e2e-artifacts/desktop-e2e-20260908-062431-556/summary.md`; 12 passed, 1 skipped, and the 3 spec file was passed. The jump is an existing case without an SSH target.
- Start refresh Repair run separately: `/tmp/todo89-start-repeat.log`, 4 passed; then after adding W 10 protection, run the entire group again.
- Each time you rebuild the actual desktop main/host/renderer. Agent code-free modification, using an existing build;configuration and billing interface with a separate test fixture, without using actual user data or credentials.
- The final log for Linux is `/tmp/todo89-submit-unit.log`, `/tmp/todo89-submit-typecheck.log`, `/tmp/todo89-submit-lint.log`; independent E 2 E type check `/tmp/todo89-ready-e2e-types.log`. These temporary paths are used only as the record, long-term case and assert code save for the current machine.

### 8.3 Exemption from review and enforcement

- No new persistence format, migration or old field compatible, no delete user configuration. No copy of the Account credential, dynamic members or the entire Effective Config to Personal.
- Config Service does not require an account interface, does not rely on Runtime implementation; Facade still provides context for trusted members. There is no new savequeue, Application-based Agent protocol or syncbarrier.
- W 08 has been subject to a diagnosis log and a failure after removal, so it is not used to claim recovery. Add Account to keep the rule and test of the edit zone under state, running no more diagnostic code.
- One formatted command was incorrectly scanned by an empty file list. After fileverify `format(HEAD) == Current content`, withdraw a pure format change to 3,719; the original name change to the 17 file is retained by the pre-formatting comparison; the original plan is unchanged. The restore content is currently available at `/tmp/todo89-format-recovery-W789JG`. Unrelated files are not included in submit; only the formatted non-empty manifest filelist is followed.
- Current has no new product behavior to be judged. Account permissions, selection restore, migrations and requestsemantics are not extended; the actual unverified multi-end range is kept on the table, not pretending to pass.
