# Todo 151: Plan independent state, input box markup, queue submitfield security and saverestore

State: In execution. 2026-09-15 users approved the discussion and started implementation. This article uniquely replaces the `prePlanMode` hotfix for Todo 152; the file name is reserved for compatible already referenced.

## The latest ruling

- The user permission is `mode: build | edit | yolo`, Plan uses `planEnabled: boolean` separately; the `auto` reserved for Runtime is not accidentally reconstructed.
- permission and Plan Independent, `yolo + Plan=true` is legal but still enforces existing planning tool restrictions. Only close Plan is approved, no restore/rewrite permission; new links no longer depend on `prePlanMode`.
- The plan and the goal are mutually exclusive. Approve the continuouscurrent Turn, not automatically send new user messages.
- No visible history of the input/output of the Plan, no newevent type of input. The runstate still needs to be sent to the client correctly by the existing configurationsync link.
- Do not change the system prompts word content, MCS transmission mode or existing toolcapability rule; only adjust the already planned/exit trigger basis for the reminder.

## UI and draft

- The selection menu still retains four items: the menu plan is topped, its separation lines are added, and the three permissions are displayed along the existing order between permissions. Three permissions only modify permissions; the program block is switched by state: open Plan when not selected; clickclose Plan again when selected; do not cover permissions, and do not place a permanent entry point.
- The icon is marked on the right side of the permission, separated by a separate 12 px high-threshold line, with the layout spacing on both sides being `gap-1` (4 px); the icon and the English Planar/Chinese Planar font form a button, duplicating the ghost style of the adjacent menu button, 28 px height, characters and inner margin. The text is written along the `@xl/composer` container breakpoint and is decided by tooling in real space unified by the actual space: first accept permission, then accept provider forehead, Computer and Plan: both the narrow width only display icon, permission and Plan buttons are 28 × 28 px square (`size-7 p-0`); width is sufficient to restore automatic width and inner margin when the display Plan/Plan, complete button is always closed and retains the unobstructed name; the width is used in Tooltool mode to share the tooltip, suspend or focus the display on the keyboard in the shutter close plan mode. The button is a unified font and icon using the secondary foreground (`text-foreground-subtle`) and maintains the color when hovered. default display bulbs, hover/keyboard focusing, replacing the original location with a close icon, without adding a tail fork; the touch end retains the bulb, and click the entire button to close Plan. Close only deleted the draft Plan, without modifying the permissions or issuing the model request. The theme is designed to be designed to be designed in a way that is consistent with the design.md theme and international.
- `/plan` reuse the boot logic; the permission loop shortcut only loops three permissions, and the mode support for the other agents is unaffected.
- The following is a list of the most commonly used names for the name of the company: Only user-initiated fork or program approval has been processed and only close correspondence is marked.
- reject/modify comments Not modifying draft: the original tag is retained and the user cannot automatically return the forked text. Generally, a Runtime snapshot cannot be used to cover a draft.
- The official, attachment, model and permission are not approved by cleanup. 2026-09-15 users clearly accept simplification: the last time the approval result first arrived, it was still marked close, even if the Plan was re-selected during the period; the same toolresult was applied only once.
- The model is directed to open the draft tag of the session when it is actually entered through EnterPlanMode; the result is directly applied when it first arrives, and no longer collects the ignored toollist, unrelated draft modified version. Generally, snapshots do not continue to cover draft, and rejection/feedback does not result in markup conversion.
- The Plan menu is an independent selection mode, with only three permissions under the separation line being mutually exclusive. The behavior of running the old staging V 4 hide EnterPlanMode tool does not prompt a re-display history when the Plan Mode plugin component is already enabled.

## Submission and Runtime

```text
Selection permissions from the menu/Plan Or a fork.
  → Only update the input box draft
  → Freeze when submit mode + planEnabled
  → Common message/queue/Guide Real consumption
  → Applications by Individual Runtime permission and Plan

Acceptance of the Plan → Agent Processing of approval → Runtime Plan=false,mode It's not changing.
                              → sync removes the corresponding draft tag
                              → continuecurrent Turn
```

- The new Submission clearly carries two values. `false` stands for close, not equivalent to field missing; the old request missing field is processed at the compatible entry point.
- Guide is not special: carrying true enters/keep Plan, carrying false leaves/keep non-Plan. The fork itself does not immediately change execution; the next submission is consumed when the close is applied.
- The state of the queue that has been accepted at the time of submission is not changed by subsequent draft or approval of the result. The user is not allowed to change the queue of receipt, consumption time and ownership, and is not allowed to return the operation that has been executed.
- Submission, EnterPlanMode, ExitPlanMode uses the logic of converting the Unified Plan. The first permission judgment and the revalidation after the parameter change read it, avoiding the yolo pre-order; retaining the original MCP, memory files and other special cases.
- Runtime state changes and draft changes are two things. reject the current round of the Plan but not withdraw from it; modify the opinioncontinue planning; neither draft. The approval request not received/unprocessed cannot be pretended to have been approved; it is not until the subsequent model request or the entire task success that the label is cleared.
- There is a complete/short programming reminder to read `planEnabled`; the actual exit link has a exit reminder, covering Guide with tool exit, to avoid permission being removed but the model still works according to the old programming instructions. The message is still the same.
- Supported modification of SessionModePort, toolstate conversion back to type, Enter/ExitPlanMode return to Schema, handler and consumer; avoidance of the state having switched but being declared a failure by the old `mode=plan` return validation. History toolresult compatible display without rewriting the old result.
- The old request takes the one-time conversion of the border: explicit planEnabled (with false) is preferred; only the old mode=plan starts Plan and retains the current basic permission; only the old non-Plan mode cuts permission and closes Plan according to the old semantics; both are missing if the current execution state is fixed. The queue execution cannot re-readcurrentstate guess value.

## Queue submitfield security: Included in this implementation

2026-09-15 user confirms: Repair the missing existing Queue field, as part of the changes to this article, and no further repair is left.

- The root cause has been located: `onTurnSteerQueued()` manually constructed QueueItem of `product-projection.ts`, missing `mode`, `modelSelection`, `sharedContextRefs`, `provenance`. The current QueueItem schema has been duplicated with `ConversationInputIntent`, but the field is optional, so the omission will not be validationrejected. Queue enhancement execution and rebuilding intent from QueueItem result in the loss of facts such as submitted permissions/models; not only affecting queue display.

```text
Composer Fixed Submit
  → Command payload → Runtime intent → Input to execute
  → QueueItem → The Commission's proposal for a regulation on the implementation of the intent → Runtime Applications
       Keep the same submitted fact, not readinput box
```

- Replicate existing public input facts and protocols to fit the entry point, centralize intent processing and QueueItem conversion; neither create a submission protocol nested in another, nor directly plug the entire sendText payload into the queue. The temporary `modelExecution` authenticationmaterials do not enter the persistencequeue.
- Complete transmission of existing model selection, permission, attachment/sharing of context reference, source linkage and delivery/order information; complete source linkage in reverse conversion. The new `planEnabled` must be passed simultaneously, making sure that the `false` remains, and cannot be judged by truthy to miss the close operation.
- The rows, original edit, re-routing, automatic and manual enhancement execution all retain submitfields that have not been explicitly modified by the operation. Only text-corrected queueedit cannot clear model/permission/Plan; it does not change queue order, acceptance/consumption time, command to beam and source ID semantics.
- Queue repair itself does not require database structure migration. Fieldrecord is missing from the original compatible processing, and does not return to the current draft guess historyselection; it is separate from the Plan save format evaluation in this article.
- The standard Guide verifies its original intent; the consumer path; request Guide, but when it retreats to the queue, it also verifies the queue back and forth. Fixed-exercise model taskcontinue limits model switching, but cannot therefore skip the permissions/Plan state that explicitly requires application, and must remove application boundaries rather than delete fixed-model protection.

## Persistence: No bulk migration old data

The old fixed base line is `staging_backup @ 790884b1ce4b990583ab40625b5f283e2169eb36`. Confirmed: `prePlanMode` is in memory only; default `SessionModeChanged` is also a memory event, not a reliable SQLite history. `session.permission.mode` is the creation time write information, `local_setting` is the project preference, and App `tasks.mode/meta_json` is the taskdexsnapshot; they cannot be confused with the latest session state or prior permission.

- The old session is not scanned back and/or rewritten, and is not used to convert old data to new migration; it is in a properly compatible old format at the unified readentry point, retaining old fields, old values and unknown content.
- `runtime/execution_state` is used to save existing session_entry, data is `{mode, planEnabled}`; the same recordsave two values, only save Runtime has applied state. Create/Real state changes normally write, and scan the old session back when not initialized. session.permission save the original data; complete cold restore with branch restore, and do not use taskdex or project preferences to cover the new version of sessionrecord.
- The old non-Plan mode can be converted to the same permissions + Plan = false; the old Plan can be converted to Plan = true, with reliable access only prior permissions, no information conservation using build, no guess full access. The project preferences/outdated index cannot be unconditionally used as the original permission.
- The new old remote protocol cannot be used to abandon the Plan and execute it again; a compatible old request is not the same as allowing a new request to be ignored by the old execute. Verify the distinction between the old version of the task/session readable file and the old version of the file. Restore the new version of the Plan. Restore the previous version and the new version. This guarantees that the old version will not be restored, that the incomplete system will not be reconstructed, and that the new record will not allow the old program to understand the independent Plan. If the old read contract requires compatiblewrite, it is limited to the extent necessary to ensure readability and to the preservation of evidence.
- The session content/task should be open when upgrading, rolling back, and re-upgrading, with the exception of the absence of a new field; and not requiring restoration of the old version that is not saved. If new tables/columns are needed, the administrator of the alternative confirm structure migration and syncdatabase is not allowed to extend this section to older data migration.
- This time, the implementation boundaries are written in batch with zero SQL structure migration, zero history. session_input.payload,message/part JSON,taskindex and automatictask start configuration compatible old mode=plan, not because the new listing deletes the value that the record cannot be read; the new input normally save the new field. The first is the "Scan History" and the second is the "Scan History" and the second is the "Scan History" and the third is the "Scan History" and the third is the "Scan History" and the third is the "Scan History" and the third is the "Scan History".
- LocalStorage draft is compatible with recent selection: the old Plan draft has been assigned to the task and the plan intention is to be retained; the new Plan is not assigned to another new task. The new task is still default Plan=false, maintained when it lacks reliable basic permission; it cannot be linked to a valid or model.

## The impact range and invariant

- Draft initialization, save, switch/refresh, new build preheating and initial transfer; common sending, queue, guide; shareimport, and other recurring new build entries.
- Share types with running schema, command admission/input facts, configurationsync with snapshots, session restore and branch restore; existing `snapshot.plan` is a pending step, prohibiting duplication as a mode switch.
- Goal: two-way mutual check; CLI: old Plan parameters; Subagent permissiondeclaration/ succession; timing; time-saving; and start parameters. Keeping the entry points both executable and fixed model boundaries, not to mention re-policy.
- Desktop, local/remote workspace, mobile shared-host semantics are consistent; keep desktop-continuous and web-remote-replayable boundaries, workpaceIdentity isolation, remoteSessionId routing and Runtime queue authority unchanged.
- Provider, model analysis policy, signature, usage with other Agent implementations are not subject to change; model selection only fixes the lost queue, does not re-decide the default or fixed model policy. The new task does not inherit Plan, defaultclose; permissioncontinue along the existing newly created taskrule.

## Order of acceptance and implementation

1. First specify the JSON save/compatible program and update the official spec, function chart, session case catalog and cover matrix; correct the function chart for the `/plan` prefix mode and the old description of the re-send.
2. Preview test: Real event projection and upgrade of Queue execute back and forth, assertmodel,mode,planEnabled(contains false) ‧attachment/context and source not lost; covers original site edit, rearrangement, automatic/manual upgrade and Guide backward. In the regression run submit yolo, the execution is still in line with yolo checktoolpermission, without losing the field along the build.
3. The three permissions+Plan are also covered: approval, rejection, feedback, active point fork; guide true/false switching and corresponding reminders/permission; equivalent idempotency; Plan is not dependent on model changes, including fixed execution of model tasks.
4. Cover new start, preheat, draft transfer, queue freeze, delay until approval of the first time to reach the cover tag but repeat the result no longer applied, old format missing field, cold restore, branch restore, rollback readable and permission not loosened.
5. E 2 E (including Plan overlay, separation lines, three permissions and queue after permissions in effect) touch/keyboard, theme/internationalisation, and mobile phone approval/re-verify; no system prompts for test change. The old data-compatible database uses a separate fixture, which does not function as a user library.
6. After the unified review, typecheck, lint, architecture check and related single tests/E 2 E, record the actual result and unverifyenvironment, and submit it.

The approval must cover the correct application permission after the `yolo + Plan=false` lineup, and the `yolo + Plan=true` still has planning restrictions and planning approval; it cannot be generalized to Plan without approval.

## 2026-09-15, still in execution, not fully received)

The following is a list of the most common types of workplace:

- Share state analysis, permission and plan separation, common input/guide consumption, fixed model application of permission branches.
- Queue project and enhance the model, permission, Plan (including false) in Submission. Share the context and source.
- Enter/Exit tool, first time with permissionvalidation again, reminder trigger; do not change the correct wording of existing prompt.
- Composer four menus, independent labels, draftsave, new task does not inherit Plan; the first version of the tool conversion directed sync.
- session_entry is normal save/cold restore, without SQL structure or bulk replenishment; history branch entries use the same historystate as the prompt message.
- Subagent retained the basic permission of the father when it inherited the Plan, without changing the existing branch of Explore and the explicit permission declaration.
- The new host and the actual CLI independently confirm Plan capability, avoiding the old end-field stripping and running under full access.
- V 4 Goal create/restore mutual rejection check; has been added after failuretest is implemented.

The actual verification:

- The 9 file, 324, and the implementation of the Guide, Persistence, Branch and Subagent with real Runtime are all supported by the Core.
- Bootstrap related 5 file, 113 item through the Queue and native command.
- UI/draft/share/approval return/service end capabilitycheck related 8 file ⁇ 55 item passed; other shared analysis and transmission tests passed, counting overlapping, not cumulative overall coverage.
- The root typecheck, CLI contracts/core/bootstrap typecheck, was passed; the root lint 0 error, 42 warning.
- Root lint default excludes CLI; otherwise, by ignoring configuration, the CLI file runs oxlint, 0 error, which cannot be considered as the entire CLI lint has been covered.
- The architecture:check --changed to 0 violation,git diff --check Passed
- Core/Bootstrap has been used for a larger range of applications, and other failures have not been fully verified with HEAD; the declaration cannot be fully validated for baseline problems or full regression.
- The desktop E 2 E has been added and tried to run, but Electron has pulled out of the session when ChromeDriver is set up, and the test has not been executed; it is not expected to pass. The phone, touch and overhead connections have not been tested.

The user's subsequent request to push and build MR is not to represent the completion of the acceptance:

1. The directory draftsync has been simplified by the latest decision (see record below); the tool notification restore that has not been received after the process has been restarted must be verified separately, not by the usual Runtime state compulsory coverage of the already drafted.
2. Review the compatibility of the old Goal control entry point with the V 4, and the permissions boundaries of the new old end/roll-read.
3. Reject/reject/feedback/manual fork, Queue Guide permission, and other interaction acceptance; current only new menu E 2 E does not represent the entire link.
4. E 2 E must run on the MacBook Pro; before that Electron started the failure from the Linux workspace, not the Pro. Current has been moved to Pro isolated copy execution, the following record is current; the remaining interaction acceptance and full-volume failure attribution are still to be completed.

2026-09-15 users requested to first push and rebuild MR: as per the review draft delivered, keeping this article uncompleted acceptance status. The remaining changes that the user has made before the start of the project are not considered to be complete delivery.

### The project is designed to be a simple project. 2026-09-15

- The user has collected the user confirmdelete `ignoredPlanToolCallIds`, the messageagewindowtool ID and the associated hook parameters.
- The new tool converted the direct assignment of `planEnabled`; retained `lastPlanTransitionId`, and the same resulting repeat snapshot is no longer applicable.
- Verified entry/exit when first arrived to cover manual re-option, re-open after approval is not re-used and deleted by the same relay, no conversion or draft; 4 file 23 item approved.
- Typecheck, lint, 0 error, 42 warning) ⁇ E 2 E typecheck, approval fixture check and architecture check are passed.
- E 2 E is a separate copy of the exclusive MacBook Pro (Darwin) `/Users/dev/Desktop/projects/Z.AI/todo151-pro.hGJ5yI/repo`; no use of the original Pro workspace and real user data.
- The actual approval case is the change in the Plan marking before/after the approval and the non-change of the yolo asserts. The Pro is built on CLI and Electron build and actually runs the test properly.
- Run back and check and correct testsync: Plan tag update before the DropdownMenu close animation is complete, test must unload and reopen the old menu; seed session title requestasync is issued, and the request count for empty `/plan` must wait for the title request. The product logic and the suggestion are not changed.
- Pro finally runs `desktop-e2e-20260915070056792-p63678-7820fb061f2b3987`: 3 spec, 6 item fully passed, independent labeling/permission/fork 1 item, tool access and approval sync 1 item, `/plan` 4 item), using true Electron and CLI, model fixture playback, and not on the providerrequestverify line.
- Before the push, the affected menu is filled in with the old assert: draftcompatibleread should be dismantled into base mode with planEnabled, ordinary submit explicitly carries false, `/plan` submit carries true; menutest is changed to verify Dropdown's permission selection, Plan independent sort and focus restore, no longer mock old components that have been removed. The product code or old format fixture is not changed.
- The product is located in the `packages/desktop/.e2e-artifacts/desktop-e2e-20260915070056792-p63678-7820fb061f2b3987/` of the above-mentioned Pro. Only to confirm this simplification and the interaction with this 6, the entire Todo 151 is not yet fully received; the phone re-connection, full Queue/Guide waiting to be completed, and the push of MR does not represent that these projects have been approved.
