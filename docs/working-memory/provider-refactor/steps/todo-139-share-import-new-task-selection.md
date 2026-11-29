# Todo 139: shareimport initializes models and patterns of regular new tasks

state: Completed, local single measurement, browser interaction and review completed (2026-09-12); complete share service end/native first RPC joint acceptance has not been completed.

## Target and root cause

The new task of shareimportcreate should maintain the same selection behavior as the normal new task of the recipient, including Provider, model, thinkinglevel and pattern/permission; and the execution settings of the non-recipient of the share.

The search baseline: local `9ea22ec1f0`; the `origin/staging` has been fetched to `eb71ba51c2`. The corresponding new task initialization code is consistent with the recent submit mode inheritance repair of `baef1544c5`, `18a963c078`. There is no new staging for this survey.

Current gap: `ConversationShareService.importShare()` did not pass model/modus selection when calling `createSession()`; directly activate the real Session after importing. Composer only read new task preferences when `sessionId === null`, and Session readsessionselection and clear blank mode. The first time shareimport skipped new task initialization, it would not automatically get the selection of the normal new task creation.

## Confirmedrule

| project                      | Priorities                                                                                                                     |
| ---------------------------- | ------------------------------------------------------------------------------------------------------------------------------ |
| Provider,model,thinkinglevel | Targetworkspace has been initialized new taskdraft → Recently received submitted full ModelSelection → Public defaultselection |
| Modes and permissions        | Targetworkspace has been initialized new taskdraft → Recently accepted submission patterns → Product default build             |

- Initialized entry points for common new tasks, both entry point shared rules, are not copied by default model algorithms within the share service.
- The default model is automatically replaced by a draft priority filter containing its explicit blank selection; a user blank or invalid selection error cannot be deleted. The current public effective selection is used to parse and validate without creating a fallback.
- Only copy selection configuration, not copy the original text, the editor content, the citation, the attachment; not delete or move the normal new task drafts.
- `workspaceIdentity?.trim() || workspacePath` read is preferred by the actual import location. Remote workspace is used when returning to local, rather than using remote sources.
- Only initialize the first import task to create. Re-import re-use Session, re-open or restore history, without covering the selection and draft that the session has saved.
- Initially only preparation of the composer draft of the session; subsequent complete Submission remains the boundary of execution of configurations submit. Importsucess is not the same as the message that has been submitted and cannot therefore refresh Recent.
- No model, Registry, or selection cannot be executed, share content can still be imported and opened; the necessary initialization is completed before public reading is ready, and selection is valid model before sending. The model request is not a prerequisite for import.

## Ownership and timing

```text
Newly built ───────────────────┐
                           ├→ Initializing new task selection with shared
Shareimport for the first time → Real workspace ──┘    → Independence Session Composer draft
                                → The user sends the full Submission
                                → The original acceptance, execution and persistence links

Re-importing/Restore already a session → The reservation is already available Session Selection and Draft
```

- Renderer holds the draft with Recent; Host provides public default and valid selection View; import servicecontinue to import the content/products/session atomic import, not directly access Renderer storage.
- Initialization occurs only once; Registry repackaging, importretry, delayed results cannot cover user-edited drafts, and cannot be linked to subsequently switched workspace/session. The system is designed to run on existing scope and initialization mechanisms without adding a timeout patch or a second syncstate.
- Import and initialization are separable; initialization delays cannot be permanently closed due to the arrival of an empty Session snapshot. The specific link is written before implementation, and can't be judged by only the default Session model.
- No changes to shared-host, desktop continuous/mobile replayable, CommandInbox, account sync or modelbinding; no history data migration, no batch replication of old importsession.

## Main location

- `packages/services/src/conversation-share/conversationShareService.ts`:import and Session create
- `packages/ui/src/root/useRootPlatformEffects.ts`: Activate the workspace/session after importing.
- `packages/ui/src/v4/composer/useDraftConfigControl.ts`: Common new task with initialization branch of existing Session.
- `packages/ui/src/lib/composerRecent.ts`, `packages/ui/src/v4/composer/composerDraftStore.ts`: Recently adopted preferences, draft storage and isolation.
- [Share feature specification](../../../conversation-share-v1.md) [Todo71](todo-71-persistent-composer-draft-and-submission-state.md): implemented the first shareimport border before sync without override existing history blank selection protection.

## Execution and Acceptance

- [x] update specifications, identify the shared initialization entry point, first import identifier and activation timeline; first test and then implement.
- [x] The same workspace contrasts with ordinary new task/shareimport: there are three cases of draft only, Recent only, public default, model identity, thinking level and pattern are consistent; the empty draft intent is not filled by default.
- [x] Coverage of unavailable models, Registry, delayed, failed selection, user-re-edit backpack; content can be opened, and initialization does not cover user intent.
- [x] The original draft text and configuration are preserved.
- [x] Cover repeated import and reopen: retain the Session draft/saveselection, do not reset the task of continuueconversation, do not update Recent when importing.
- [ ] Interacting with the model/level/modes of the tool after caseverifyimportopen, and the complete modelSelection/mode and share context_refs of the first submission, not only check the menu text; keep the existing E 2 E pending/promotion rule.
- [x] Batch running the relevant single-task, browser or E 2 E type, lint, architecture check; review all requirements and submit after normal new task/historyrestoreregression, record multiteamverify restrictions.

The existing import services and the Composer Initialization test in the survey approved 27; they demonstrate the boundaries of the status quo, not the implementation of the Todo or the acceptance of new behavior.

## Implementation and review of the 2026-09-12

The real Hook and the 10 browser group pass through, Root/Recent/default, clear blank selection, delay and user pre-selection, real identity, and repeated import uncovered verify. The first modelSelection/mode uses the true freeze functionverify;context_refs to keep the validation of the code through a single verification and a full share service end→ native RPC running untrue, which is still maintained.

For the evidence of the batch, both the failure classification and the multi-end limitation see [This round of review records](../research/todos-136-139-140-review-20260912.md). Do not write the unmetered range as pass; do not push automatically.
