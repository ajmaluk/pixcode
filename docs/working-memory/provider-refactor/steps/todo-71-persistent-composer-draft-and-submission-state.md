# Todo 71: Composer Draft persistence and Submission state

> verify attribution update (((2026-09-09): This article is about the remaining default/failure/manual promotion uniform transfer of [Todo102](todo-102-verification-debt-closeout.md), close to the independent verify sequence in this article; history evidence is preserved, transfer does not represent test approval.

> state: Complete implementation with phase acceptance (2026-09-04)
>
> Source: After switching mode in Session, the Composer is covered by the old value of Agent Session Snapshot, which appears as a menu that cannot be switched
>
> Depends on: Active Model of the Todo 68 executing fact crossovers; history of the Todo 70 Session Selection migration boundaries
>
> The latest ruling: Leave a selection missing/invalid when it is already available, do not automatically cut the default model, do not bounce in default prompt. The same rule is used with Todo 70.

## 1. The problem is

The composer expresses what the submission preparation will send the next time. Current implementation dismantles the state in several places:

- The text and the lexical state are entered into `V4ComposerDraft`;
- `mode` and `modelSelection` remain with React `draftConfig` only;
- The Workspace Store also saves `draftPreferredModel`, `draftPreferredMode`, `draftPreferredThoughtLevel`;
- The mode also has a universal local storage preference;
- The toolbar for Session is already available and the Agent Session Snapshot is still being read;
- Additional temporary merges of Snapshot, Draft and Preferred state for submissions.

Renderer is not a complete, stable Composer fact source. The typical error timeline is as follows:

```text
There are Session Snapshot.mode = yolo
            |
            v
Composer display yolo
            |
User selection build
            |
            v
React draftConfig.mode = build
            |
            v
Components rendered
            |
            `-- And from Snapshot.mode read yolo
                    |
                    v
              The menu looks like switching failures
```

This is not a problem with the menu component itself, but rather a Composer state ownership error: the Agent Session state that was already running before sending the state is continuously reverse driven.

## 2. Targetstate

The existing Composer Draft is extended to be the only continuity carrier of Composer. Renderer memory mode is responsible for instant interaction, and Permanent Draft is responsible for restarting, cutting pages, and Session restore; Agent Session Snapshot is no longer used as a real-time input while the Composer is alive.

```text
                    open / restore Composer
                            |
                            v
              Persisted Composer Draft
                ├─ text / editor state
                ├─ mode
                └─ modelSelection
                            |
                            v
                 Composer In-memory State
                 Only before sending UI The facts
                    |               |
             User modification               | submit
                    |               v
                    |        immutable Submission
                    |          ├─ prompt / attachments
                    |          ├─ mode
                    |          └─ modelSelection
                    |               |
                    `---- persist  v
                              Agent admission
                                   |
                                   v
                         Session execution state
                                   |
                                   v
                          immutable Active Model
```

The core principles:

1. Composer only maintains the complete state of the submitter the next time;
2. Submission is freezed after its state is created, and does not read Composer or Session again;
3. The Agent Session state can record the fact that the Submission has been received, but no longer continue to re-project to the Renderer Composer;
4. Active Model continue is managed by Todo 68 management, without entering Composer persistence;
5. The `LastSubmittedState`, `SessionComposerState`, Context Model Snapshot or new Provider/Model DTO are not added.

### The relationship between 2.1 and model cache

The permanent Composer Draft does not directly determine whether the Prompt Cache is hit by the server end; the cache still depends on the actual request's Provider, Model, Options and Prefix. It is used to save the user's continuous mode/ModelSelection, to avoid accidentally jumping to another model or mode when clicking, restarting or resendring Snapshots, thereby unintentionally changing the forwarding of subsequent requests and destroying the cache continuity. It is therefore a product state of cache stability prerequisite, but not a new cache configuration layer.

## 3. Composer Draft Agreement

Repeat the existing `V4ComposerDraft`, and add the current scattered execution selection to the same record:

```ts
interface V4ComposerDraft {
  text: string;
  editorStateJson?: string;
  mention?: ComposerMentionPrefill;
  mode?: CollaborationMode;
  modelSelection?: ModelSelection;
  updatedAt: number;
}
```

The field of choice here serves only persistencecompatible and initialization processes. After the Composer is initialized, the memory mode should hold the complete `mode` that can be submitted; whether `modelSelection` is empty is determined by the current `ModelSelectionView` and the initialization/failure rule; no fallback after a selection has failed.

The current `V4ComposerDraft` local storage key and file head are all `v1`. The `mode/modelSelection` added to this round is a backwards compatible sheet that can be used to continue v 1 without additional key movements; however, Reader must be validation draft and new sheet by category and cannot continue to directly assert the `scopes` in the `JSON.parse()` result as the current type. The old Draft was normally read only when text/editor was available, and only one missing field initialization was performed in accordance with 4 section.

### 3.1 Does not write draft content

- `maxOutputTokens` is not part of ModelSelection nor is it part of Composer Draft. The agent framework must be explicitly input based on the task at each model request; selection `optionSpecs.maxOutputTokens.max` itself can be the legitimate explicit decision.
- Endpoint, API Schema, credential, Properties and Option Specs are not included in the Draft; they are analyzed by the target host registry when executed.
- Active Model is not persistent.
- The model selection is no longer called the persistence `provider/model/thoughtLevel`.

### The 3.2 attachment boundary

Logically, the Composer state still contains attachment, and Submission must freeze this attachment; but the current attachment contains the unsecured `File`, `objectUrl` and localpath ownership of the restore that is not safe to restart. The following is a list of all the protocols that have been used in the past:

- Composer Continues is held by the current memory attachmentstate while the composer is alive;
- Submission is entered with prompt, mode, ModelSelection when submiting;
- This persistence extension covers only the existing safe sequentiality fields and `mode/modelSelection`;
- The restart of the attachment restore is left to a separate design and cannot be executed by invalidating the object URL or unvalidationlocalpath directly write the Draft permanently.

> 2026-10-14 update: The [Composer only persistence text draft](../../../ui/composer-text-draft-persistence.md) is replaced by the empty persistence and initialization rule. In the following history design, the text of the Instant Write Draft blank retains the configuration blank as a current implementation contract.

## 4. Initiate the rule

Initiation is only performed once when Composer create, Workspace/Session scope is switched or restored. After completion, the normal React render will no longer merge the Session Snapshot with any of the default values.

### 4.1 Has already been session

```text
current Session scope The duration of Composer Draft
        |
        +-- There are Draft --> Restore; fails selection by paragraph 7 The reservation
        |
        `-- It doesn't exist. ------> From Session Selection + Session mode Starting a new one
                              |
                              v
                         Write immediately Draft
```

Session Selection and mode are just the seeds of the old Session first to create Composer Draft. After the initialization is complete, even the Agent Snapshot update cannot cover the Composer that the user is editing.

When Todo 70 returns unbindingselection, Draft also retains empty model or empty Reasoning, no longer running default model initialization, and no longer pops up prompting. Old Draft can be initialized once the missing field is only text/editor; however, Draft that is initialized and left empty due to a failure does not belong to the old Draft and cannot be filled in with Session/Recent/preferred after remunt, page cutting or restarting. Use the `mode` in Draft to determine whether the initialization is complete: initialize the always save mode, including the state of the clear empty model; the old text draft has no mode. Do not judge whether an initialization is necessary or not by `modelSelection === undefined` alone, or by a new independent business state library or other initialization symbol.

### 4.2 New Session / Empty task

```text
Root Draft (scope = __draft__)
        |
        +-- There are Draft --> Restore; fails selection by paragraph 7 The reservation
        |
        `-- It doesn't exist.
              |
              +--> current View It's still legal in China workspace App Recent
              |
              `--> Host preferredSelection

modeThere are Root Draft Priority; new Root Draft readcurrent workspace of Composer Recent.modeMissing or illegally used build
```

Host `preferredSelection` already contains the same result for Configured Default and Registry fallback; Renderer does not copy this algorithm, nor does it automatically infer based on the Provider, model name or account type.

The above Recent/preferred is only used for a new task that is actually first created and does not have a permanent Draft, and cannot be used to fix the empty selection of an existing Draft. The user activates the new model selection and still starts the model rule at the normal level; this is not the same as automatically adding the default saved Reasoning value.

### 4.2. 1 ZCT- 2098314627607224320: The new task is inherited by recent submit permission

Reason for fixing: The source of the root draft migration to the session after deletion is the correct task isolation, but the new root fixed build lost the next task permission inheritance. Extend existing App Recent to Composer Recent, save model with mode; do not modify shared ModelSelection type; do not restore second set universal mode preference. Recent continue is isolated by `workspaceIdentity?.trim() || workspacePath`, and remote values cannot be sorted by the same path. The desktop and mobile phones each have Renderer Recent.

```text
User selection -> current scope DraftThe first is the "continuous persistence".
Submitted by the user -> Freezing modelSelection + mode -> CLI accepted -> One time to write Composer Recent
New task -> There are Root Draft Priority; no time to use Recent Starting a new one -> current scope Draft
Snapshot / Recent Updated and updated -X-> The first Draft
```

- Acceptance includes queuing, not waiting for execution to be completed; execution after failure does not cancel accepted selection.
- Not sent, rejected/failed, empty session preheated, historyyrestore, repeat ACK not refresh Recent
- The same Renderer/workspace launches the order record candidate by actual command; only newer accepted commands can cover Recent. The ACK does not read current menus, does not cover new user drafts.
- The model selection is validated independently of the mode, the bad model does not lose the legal model, and the bad model does not lose the legal model.
- Recent writefailure only record UI logger warns not to send the received report as a failure. The existing draft and history session are not bulk replicated.
- It is a simple way to save the app after the app composes. The shared-host, owner, command-inbox, and restore protocols are both reliable attachments for desktop continuous and mobile replayable.
- Regression must be true click New Task; prove the toolbar, lasting Draft, and subsequent tool execution permissions are consistent, and keep the Session/Root unintended to be sent separately.

### 4.3 Restrictions after initiation

- Initiate the result immediately into the same Composer memory mode and persistence, without keeping the UI display only, and the half-state of the Draft file that has not yet entered;
- Modes and models selection use the same set of stateread principles;
- Not recalculating priorities for each rendering, snapshot event or submission;
- The Prompt CLI, TUI, Automation, Repo Wiki, Subagent and Off-Peak continue to use their respective Draft/Config/Record, and no longer use the App Composer Draft.

## 5. User modification and persistence

When a user changes a mode or ModelSelection:

```text
Click menu items
    |
    +--> Updated immediately Composer Inner memory
    +--> Close the menu
    `--> persistencecurrent scope The whole Draft
```

- The UI does not wait for the host/agent ack to display the new value;
- mode and ModelSelection are low frequency discrete operations that can be changed immediately after persistence; text can still be used along existing anti-write;
- Empty text is not equal to empty composer. As long as the scope is initialized and holds mode or ModelSelection, the normal persistence must keep the record; delete the entire scope can only run explicit cleanup interfaces, and cannot continue to use blank text and editorStateJson as blank conditions;
- persistencefailure records only one diagnostic log and does not roll the UI back to Agent Snapshot;
- The same scope is continuously modified to comply with the latest intent wins, and the old asyncresult cannot cover the new memory mode;
- key continue using `workspaceKey = workspaceIdentity?.trim() || workspacePath`, scope using Session ID or `__draft__`.

This Todo does not introduce cross-window distributed locks or new Host Repository. The current localStorage carrier can continue to be used; if the same multi-window sync editing session is required, it should be treated as a standalone sync design.

### 5.1 Draftcapacity

Composer Draft is no longer scope-based. Modelselection is a long-term user state and cannot be silently deleted along the fixed limit of a temporary text draft; remove only when the user explicitly cleanup scope or storage itself rejectswrite.

## 6. Submit time order

### 6.1 Create Submission

Submission must be copied from the same Composer memory mode at the same time:

```text
Composer State
├─ prompt
├─ attachments
├─ mode
└─ modelSelection
        |
        v
One that cannot be changed Submission
```

The submit function is prohibited from adding the following field:

- Agent Session Snapshot;
- Workspace `draftPreferred*`;
- The following is a list of the most commonly used methods of storing data:
- Another modelstate that came before submit.

### 6.2 Submission accepted

After receiving the success, only delete the content that has already been sent and keep the execution selection:

```text
Before submit Draft
├─ text = "Please fix the problem"
├─ attachments = [...]
├─ mode = build
└─ modelSelection = DeepSeek/high
        |
        v
Submission accepted
        |
        v
After submit Draft
├─ text = ""
├─ attachments = []Just memory
├─ mode = build
└─ modelSelection = DeepSeek/high
```

- Session: Draft after the original Session scope save has been cleared;
- New task from `__draft__` to create a real session: move the saved mode/ModelSelection to the new Session scope and delete the old Root scope;
- Composer Recent in the App Save the last time a user receives Submission, freeze model selection and mode, not by menu click, empty session preheat or historyyrestoreupdate;
- The Agent Session execution state cannot be updated prior to Submission success when receiving/starting the border update.

After successful cleanup, the local revision/token of the current submission must be included to prevent the delayed result of removing new inputs generated by the user during the waiting period:

```text
Submission A From Composer revision R create
        |
        +--> Wait for it. Agent admission
        |
Usercontinueinput or debugComposer The Commission has already R+1
        |
Submission A Accepting Success
        |
        `--> The only thing that cleans up is that it's still a part of the R Submitted content
             I don't want to clean up. R+1 The text, attachmentmode Or ModelSelection
```

This is a local comparison of single submit operations with cleanup conditions, not `LastSubmittedState`. Regardless of whether a conversion is made, the mode/ModelSelection stored in Composer after submitsuccess is set to the current state of memory.

### 6.3 Submitfailure

- When Submission is not accepted, restore or retain the text, attachments, modes and ModelSelection before Submission;
- The restore prompt is not allowed but the selection is lost.
- failurerestore cannot be covered again by delayed cleanup operations;
- Do not create `LastSubmittedState`, submit the previous snapshot as local rolling materials only for this async operation.

Root scope transfer also follows the latest intent wins: prior to writingetarget Session scope, successfully deleting the corresponding Root scope; if the Root Composer has already been updated during the acceptance, only the corresponding state that has been accepted this time may be moved, and the Composer after the update cannot be covered with an old snapshot.

## 7. Registry update and selection are not working

When changing the Registry revision, the ModelSelection of the current Composer Draft must use the new `ModelSelectionView` validation. validation only occurs when View is truly Ready and revision has been advanced, and loading/error/unavailable is not considered to be selection invalid.

```text
Persisted / In-memory ModelSelection
                +
Ready ModelSelectionView(revision N)
                |
                v
          Level by level validation Selection
          |
          +-- It's all working.
          |      `--> It's been preserved
          |
          +-- Provider Or Model Failed
          |      +--> The whole thing Selection Empty
          |      +--> Not used Host preferredSelectionThe warning
          |      `--> Prohibit Submit before the user completes the selection
          |
          `-- Provider / Model EffectiveReasoning Missing or ineffective
                 +--> Keeping providerId/modelId
                 +--> Just clean. reasoningLevel
                 +--> Do not automatically fill levels, do not bounce tips
                 `--> Prohibit Submit before the user completes the selection
```

The following situations repeat the same validator, but must distinguish between failure levels:

- Provider not present or non-selection; Model not present or non-selection: model identity has expired and the entire Selection is invalidated;
- The `values` is no longer a current model, or the reasoning for the submit contract is missing: the model identity is still valid, only the `reasoningLevel` is empty.

The following requirements are met:

- When the Provider/Model fails, keep the empty selection and do not use the Recent,Configured Default or Host preferred automatic replacement.
- Reasoning Failure to automatically replenish the highest, lowest or Configured Default, and modify the Provider/Model that is still valid;
- An empty model or empty Reasoning is only expressed by controlled blank and non-submitstates, without toast, dialog or additional default banners; delete corresponding notifications and re-logic;
- After the state is cleared, the instant update memory mode and persistence, subsequent rendering, revision, page cutting and restarting cannot be filled automatically;
- The entire new draft never had a selection and was initialized normally when it was not a permanent draft.

The existing `ModelSelection` durable structure allows `reasoningLevel` to be temporarily absent, so there is no new `PartialModelSelection`, `ComposerModelChoice` or other intermediate DTOs here. This unfinished state can only exist within the boundaries of Composer Draft and historyyrestore; when creating Submission, it must pass the completeness validation, and the ModelFactory still only receives the complete, executable Selection.

Todo 70 deals with the migration/unbindingstate of the old Selection during the Restorehistory Session; this section deals with the selection of the Composer that is already normally open after the Registry update. The two are united by a non-empty, non-automatic substitution, non-starting tip, and no longer retaining the failed fallback that is distinguished by the scene. cancel is a notification that selection leaves empty, not normal error feedback for actual request failure, submitfailure or persistence failure.

## 8. Queue, Guide and the boundaries of execution

This Todo does not modify Queue and Guide's product semantics, but only fixes the Submission boundaries on which they rely:

- Queue item save complete Submission when in line; do not read Composer or the latest Session Selection when out of line;
- Click to click immediately and continue to use the Queue item's own Submission;
- After the current Loop receives the Guide, update the Session execution state according to the existing atomic boundary and use the new Active Model from the legitimate model-step;
- Registry specifies the failure and retains the input when the queue changes causing the Selection of the Queue item to fail and is silently routed to another Provider/Model/Reasoning;
- Desktop `continuous` and Mobile `replayable` only transmit the same submitted Submission, neither deriving the default values nor creating a second accepted-input queue in the Renderer.

Larger product semantics that line up with the instantaneous directory of the pump has previously decided to postpone, and Todo does not take the opportunity to modify the `sendQueuedNow` or default to the instant behavior.

## 9. Existing implementing cleanup

### 9.1 Merge Composer state

- Extend `composerDraftStore.ts` to allow read, save, cleanup and scope transfer to retain mode/ModelSelection;
- `ConversationComposer`, `SessionPane`, Toolbar and mode/model controls are read in Composer memory mode;
- submitsuccess is a complete draft from the delete to the deleted content, and the mode/ModelSelection is retained.
- Root Draft adds a clear scope transfer test when creating Session.

### 9.2 Delete second fact source

After the consumer has proven that there are no other products, delete or narrow down:

- `draftPreferredModel`;
- `draftPreferredMode`;
- `draftPreferredThoughtLevel`;
- Renderer Global `draftModePreference` is a continuous fallback to the current Composer;
- The dynamic spelling of Snapshot + Draft + Initial Config in `resolveCurrentComposerSubmission()`;
- The toolbar is based on the logic of the `snapshot.config` readcurrent mode/model;
- Use Agent config CAS as the path to clickconfirm the mode/model menu.

Before deleting, individual confirmations are required to be audited by reference. If `draftPreferred*` still serves non-Composer products, consumers must be dismantled first and the shared state must not be removed mechanically.

### 9.3 Maintained but redefined

- Session Selection: Reserves, indicating the intent of the permanent model that the Agent subsequently executes; does not directly render Composer;
- Session mode/runtime config: Reservation, service permission, tool behavior, restore and protocol execution; only providing an initialization seed when the Composer is missing the first draft;
- Prewarm: can continue to receive the current complete Composer configuration for startup performance and readiness, but it is not the UI's actual source, and the first official Submission still must carry the mode/ModelSelection atoms;
- The settings of the `followupMode` and other settings that are not part of the Composer model/mode closure are not mechanically deleted.

## 10. Named after the closure

The name must reflect state ownership:

- The `draftConfig` is renamed `composerState` or `composerDraftState`;
- `resolveCurrentComposerSubmission` is changed to the name of the Submission string from the Composer snapshot to the expression string, e.g. `createSubmissionFromComposer`;
- `getModelSelection()` on the Agent side, if the actual session reads subsequent selection, change to `getSessionModelSelection()` by using Todo 68;
- `currentModel`, `currentMode`, which may be a composer or a mixed agent runtime indicator, is prohibited.

The specific name is intended to be true when the actual duties are realized, not to be renamed new packaging layer or compatible alias.

## 11: Interlayered effects

| Levels            | The changes in the Todo                                 | What Not to Let Happen                                 |
| ----------------- | ------------------------------------------------------- | ------------------------------------------------------ |
| UI / Composer     | Full memory mode, menu interaction, selection free mode | Every time a session snapshot is rendered, it is read. |
| Draft persistence | persistence text/editor/mode/ModelSelection             | persistence Active Model, credential or Option Specs   |
| Submission        | One copy of the complete Composer state                 | Submit and then add mode/model from Session            |
| App Recent        | Save Selection + mode of recent Submission              | Click on the menu to update Recent                     |
| Agent Session     | Record execution state after receipt                    | The real-time store for Renderer Composer              |
| Registry          | Ready View, preferred and Selection validation          | Renderer replicates the fallback algorithm             |
| Queue / Guide     | Submission frozen                                       | Compose and read again                                 |
| Remote            | Transmit the same Submission as the workspace identity  | Relay/Main Holding Composer business state             |

Automation, Repo Wiki, Subagent, Off-Peak, Bot, Prompt CLI and TUI are not in the App Composer Draft. This wheel only verifies that they are not cleanup mistakes by the shared helper.

## 12. Test preliminary plan

### The 12.1 Draft Store is a single test.

- The model selection method is based on the model selection method and the complete ModelSelection JSON round-trip.
- `workspaceIdentity` is preferred to `workspacePath` isolation;
- The session scope is not linked to `__draft__` data;
- Only mode/ModelSelection, text is kept Draft when available;
- Removing submitted content does not remove mode/ModelSelection;
- Root scope is not left after the new Session scope is moved;
- The old version of the Draft only has text/editor that can be read and initialized once;
- save 51 scope not deleted; 500 normal retained; 501 deleted the oldest scope as of update time, retaining the new write item;
- Only records of mode/model selection or left blank selection are normal round-trip within capacity, and are not deleted due to blank text.

### 12.2 Composer component test

- Display new values and close the menu immediately after the session click mode; Snapshot rendering cannot be covered;
- After switching Model/Reasoning, the UI, Draft and Final Submission are consistent;
- Restore the same mode/ModelSelection after app restart/component remount;
- Submission success clears text but retains mode/ModelSelection;
- Submission failurerrestore full state before submission;
- Chinese input, attachment and both sends are non-regression interactions.

### 12.3 Registry failed test

- The entire Selection is left blank when the Provider or Model fails; it will not automatically replace the View with `preferredSelection`;
- The old session unbinding, the existing Draft failing, restore Draft empty remains empty; the first real new task initialization is still preferred;
- Reasoning Retention of the Provider/Model when missing or invalid, only clear Reasoning, Renderer does not automatically select the highest or lowest level;
- Reasoning to prohibit submission before re-selection, and to construct a complete Submission after selection is complete;
- Prohibit submission when the empty model or Reasoning is not selected;
- Clear model/Reasoning does not run inefficient prompt, and repeat revision/remount does not run;
- Loading/error/LKG switching failed without error reporting;
- The remaining empty state is persistence, which does not restore the old default value or automatically replenish the default value after restarting.

### 12.4 Submission / Queue / Agent Integrated test

- Submission Atoms carry prompt, attachments, modes, model selection;
- Submission that has already been submitted after modifying Composer;
- The queue out and click clicks can't read the Composer/Session current value immediately.
- The session state is consistent with the Submission after Agent admission;
- The Active Model of Todo 68 is created by the Submission Selection, and the Context/Tools/Request is not delayed by a single shot.
- Selection sequence specifies failure and retains input when subsequent failure occurs.

### 12.5 App E 2 E / MacBook Pro is a computer that is designed to be used in the computer.

At least verify:

1. The conversation has been cut from the full access menu to the automatic edit menu menu, the menu is instantly close and display correctly;
2. The message is not sent, the task switches back and selection remains;
3. The selection is still maintained after the reset of the App;
4. After sending the text successfully, the mode, Provider/Model and reasoning are not returned to the old value;
5. The first request is to use current Composer Selection to continuously switch different Providers with the same model ID.
6. Registry update leaves the model blank when the Provider/Model fails; Reasoning leaves the Provider/Model blank when it fails separately; and both do not bounce prompt, continue to remain blank after restarting, and can be sent after user re-selection;
7. Both Desktop continuous and Mobile remote replayable receive the same Submission configuration.

The new or updated Desktop E 2 E case must be used for UI interaction; verify in the MacBook Pro as required by the user. Newcase is a process that is not automatically translated into a pending file.

## 13. Document sync

Sync is updated:

- `design/interaction/selection-state.md`: submitsuccess only removes content, retains the Composer execution selection; clarifies the attachment persistence boundaries;
- `design/interaction/interaction.md`: Session state only participates in initialization once the Draft is missing;
- `design/interaction/submission-delivery.md`: Submission from the full Composer snapshotcreate;
- Conversation Protocol / Product State Space / Case Catalog:update Composer state owner, successcleanup and Queue freeze cases;
- Feature Graph: delete Renderer from the old side of the Continuous Projection Mode/model from Session Snapshot;
- Todo 68: Only keep the Active Model/Context facts within the Agent, and not assume the Composer persistence;
- Todo 70: Repeat the same Selection validator, unify the blank, do not automatically replace, do not bounce prompt, deletehistoryrestore/active draft policy fork.

In the current Case Catalogue, I 50 / I 51 / I 52 should be reviewed according to the new state ownership of the model/mode menu operation as Agent config CAS: save the current UI intent, latest intent wins, first submission readiness barrier, and delete the Agent Snapshot is an old assumption that the Composer confirm source is implementing.

## 14. Not included in Todo

- Do not modify Queue and Guide/Instant product semantics;
- `outputStyle` does not address the history consistency issues within the same Turn;
- The following is a list of the most commonly used methods of execution.
- The domain structure of the Provider Config, Account Overlay, Registry or ModelFactory is not changed.
- The following is a list of the most commonly used automation rules:
- No new timeout, routines or Session/Renderer two-way sync protocols are added;
- Do not lower the Composer state to Desktop Main, Relay or Remote Host.

## 15. Finished the standard

- The composer's text/editor/mode/ModelSelection is expressed by a memory mode and a corresponding durable draft;
- The Agent Snapshot of the Session can only be initialized once and cannot cover the Live Composer;
- The mode/model menu click is immediately effective, closes the menu, and restores after clicking and restarting.
- Submission Atom freezes Composer state, only removes the sent content after success, and fully restores failure;
- Registry fails to run the unified validator; Provider/Model fails to remain empty; Reasoning fails to clear the empty level and retain model status; does not automatically replace, does not bounce prompt, and leaves the empty state after restarting;
- Queue,Guide,Desktop continuous,Mobile replayable does not read Composer or create second selection fact;
- Redundant paths such as `draftPreferred*`, dynamic Snapshot merge and old mode preference complete reference audits and delete as much as possible;
- Todo 68 / 70 sync with the design documentation, leaving no contradictory state ownership descriptions;
- The following are the results of the single-test, Bootstrap Integration Test, Desktop E 2 E, `pnpm typecheck`, `pnpm lint`, Format Check and `git diff --check`:
- Evidence of MacBook Pro recovery issues and recovery after recovery.

## 16. Implementing the record

The following is the full text of the application.
