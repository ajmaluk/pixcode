# V4 Authorisation Conservatory Design for Left Status

## Objective

Fix the state of the V4 left task list without synchronization and prevent the re-inclusion of the sorting return of the "open the historical task and jump to the top" after the fixation:

- Clear without reading blue dots when opening the task and with tasks-index Final agreement;
- Backstage session in. `prewarming/running` Show the circle, enter. `error` , and displays an error state;
- %1 userInput Block request to show light attention labels in the sidebar;
- Title, unread, pin/archive, open/resume, snapshot replay not to falsify session time;
- When restarting to click on "New Dialogue" from a non-current workspace, the visible draft is intended to take precedence over the workspace last-session/group/pane Recovery;
- desktop `desktop-continuous` With Mobile `web-remote-replayable` Restoring the finality of authority from the same field, while maintaining their respective boundaries.

It's not to remove Zustand. Zustand continues to carry `activeTaskId`, navigation history, drafts and renderer-local UI; This time only removes the sidebar business facts `taskRuntimeByTaskId`,`taskUiByTaskId`,`taskUnreadByTaskId`,`taskListCache` is the reading dependencies.

## Root causes and nature

This is a design omission superimplementing bug:

1. V4 sessions-index Replaced old runtime monitor, but `TaskListItem` Still reading running from old Zustand runtime Map, so in real time `SessionSummary.phase` Nor will you turn around when you reach the list.
2. `useWorkspaceTaskNavigation` We'll check the old ones before they're read. `taskListCache`/optimistic cache; The current task is actually at the point where it's lighted but undecided. `unreadAt`.
3. Activate pane from `ConversationSnapshot.pendingInteractions` Rendering blocking cards. The sidebar is still old. `taskUiByTaskId`;`SessionSummary` There is no light input field, permissions and user input requests cannot be synchronized.
4. `mapSessionSummaryToTaskMeta` Real time. `phase/lastActivityAt` Fill in Enduring Semantics `status/updatedAt` Query Cache. whole-meta Use 'newer 'merge updatedAt Winner. tasks-index Mutation so you can manipulate the sorting of lists, old optimistic `unreadAt` It can also hold back the authoritative removal results.
5. V4 `usePaneSessionPersistence` Take it. `activeTaskId=null` It was also explained as "cold start not resumed" and "user clearly entering the new draft". B starts when the user clicks on a 'New Dialogue' that is not the current workspace B from workspace A `startDraft`, then restore first mounted effect will still be read `pixcode-v4-last-session` And choose the old task. The workspace line entrance also bypassed the new ones that were created around the world. `deactivateActiveGroup + resetToPrimaryPane`, leads to last-session The new intent is likely to be covered by the group Primary binding and pane playout.

The repair of the existing "configuration/opening of tasks without bumping activity" is correct; This design retains the repair and further prohibits membership/meta mutation enters an active sorting field.

## Identified product boundary

1. Emerging permission/userInput Request is a user-resistible activity that can be updated `lastActivityAt`; I don't think I'm going to be able to do that, but I'm not going to be able to do it again.
2. Project / Timeline uses two layers to sort: `prewarming/running` The task first creates a top run layer with a fixed inside of the run layer `createdAt` Rewinding; Non-run layer selected by user `Created` / `Updated` rules. Running `lastActivityAt` Displays and activity facts can still be updated, but cannot be part of the internal sorting of the operating layer to avoid a double-shot switchback due to a flow of events. Unread, retitled, pin/archive Wait. tasks-index (a) The order of the mutation is not changed; Grouped view `sort_order`.
3. The selection of the mission is immediately optimistic about removing the blue dots; Undo it when it lasts and pulls it back, blue dots can come back, and UI can't lie for a long time.
4. Lord leaving icon priority `error > unread > running > none`.permission/userInput Use an independent attention label to coexist with a leating icon.
5. Turn circle only for current sessions-index snapshot/Real-time projection. `prewarming/running`; tasks-index History `status=running` Can't trigger the circle alone.
6. (a) Desktop complete validation of consinouous interactive closed loops; Cellular authentication snapshot/gap after the field, does not set up with the partition, queue, subagent.
7. The intention of the user to click "New Dialogue" visiblely is to have priority over local recovery. It's cold. `draftFocusVersion=0` allows the restoration of last session; `startDraft` The added version must be kept and the corresponding text cleared last-session, and exit desktop workbench group/ reset the Primary pane. Normal workspace active (no new click) can still resume last time atsk.
8. Normal backstage task can generate unreadable at turn end; Only authoritative projection enters when Goal exists `verified` It's the border that's finished. `notSatisfied`, auto-continuation, Stop/Neither cancellation nor non-adoption of the verifier produced complete unread; The real error still creates unread as a failed reminder.
9. Workspace collects its unread state (non-pinned, non-archived)task at the time it closes; Expands only the blue dots back to the specific task line, which is not the same as read. Aggregation must be calculated before the page break, without missing the current unrendered hidden tab.

## Status Ownership

```text
CLI conversation projection
  └─ sessions-index/<workspaceKey>
       ├─ phase --------------------------┐
       ├─ lastActivityAt (unique sorting authority) --┤
       ├─ hasBackgroundWork --------------┤
       └─ pendingInteractionSummary -------┤
                                           v
tasks-index.sqlite ----------------> TaskListRowState ------> TaskListItem
  ├─ pinned / archived / group             ^
  └─ unreadAt ------------------------------┤
                                           │
renderer field overlay --------------------┘
  └─ Cover only the owned field being submitted, not the entire row

Zustand (continue to remain)
  ├─ activeTaskId / navigation / draft / local UI
  └─ draftFocusVersion (explicitly create a new intent generation)

localStorage layout persistence
  ├─ last-session (recovered only during cold start and without explicit draft intent)
  └─ workbench group / pane layout (exit/reset when explicitly new)
```

### Authoritative supplements (2026-07-20)

The chart above is only for the award field owner, does not allow `sessions-index` The expansion to a lasting line line full set. Project, Timeline, Pinned, Archived and Grouped tasks-index Decides that, sessions-index Covers only life. activity/detail Fields; Keep static tag rows while you are not available. The new undowned library window continues with the renderer optimistic overlay, which is taken over by the taskrow after the library is down. Complete borders and examples `docs/superpowers/specs/2026-07-20-sidebar-task-row-authority-design.md`.

Always use the key `workspaceKey = workspaceIdentity?.trim() || workspacePath`; File path displays and service calls continue to use the implementation path `workspacePath`. Remote service selection must also be maintained `remoteSessionId`, can't just hit by a path.

## Data contracts

### Activity Summary

sessions-index Keep lightweighted topic, `SessionSummary` Add optional blocking interactive summaries. Summary only kind/count, does not contain orders, questions, answers or other sensitive payloads. The old fame missing field has an equal value of no attestation.

```ts
type PendingInteractionSummary = {
  permissionCount: number;
  userInputCount: number;
};
```

`SessionSummary.phase`,`lastActivityAt`,`hasBackgroundWork` This post is part of our special coverage of the World Summit on Sustainable Development (Habitat II). Active pane still from complete `ConversationSnapshot.pendingInteractions` Render interactive cards. If two types of requests exist simultaneously, keep two counts in the sidebar and display the layer priority userInput (b) The number of cases to be processed is expressed in total; Do not lose permission fact.

### Sidebar Line Projection

Add UI-only `TaskListRowState`(the final name can be adjusted to the existing directory as agreed) and no longer hide real-time provenance into a permanent way `PixCodeTaskMeta.status/updatedAt`:

```ts
type TaskListRowState = {
  taskId: string;
  workspacePath: string;
  workspaceIdentity?: string;
  title: string;
  createdAt: number;
  activity: {
    phase: SessionSummary["phase"];
    lastActivityAt: number;
    hasBackgroundWork: boolean;
    pendingInteractions?: PendingInteractionSummary;
  };
  membership: {
    pinned: boolean;
    archived: boolean;
    unreadAt?: number;
  };
  persistedMeta: PixCodeTaskMeta;
};
```

Query Cache can continue to cache list entities and query results, but API You must press the field owner check. No, no, no. `setTaskUnread`, rename, pin/archive Return the whole `PixCodeTaskMeta` Overwrite an action field; Prohibited tasks-index It's... `updatedAt` Line Updaed View.

### The indicator.

```text
phase=error                         -> error icon
else membership.unreadAt is set    -> unread dot
else phase in prewarming|running   -> spinner
else                               -> none

pending userInput/permission       -> separate attention tag
```

`completedInterrupted` Do not show error; History tasks-index I'm sorry, but I can't. sessions-index still error when not hydration fallsback, never producing running spinr. Snapshot once it's arrived, activity full field by sessions-index Replace.

## Unread Generate and Aggregation

```text
sessions-index terminal summary
  ├─ phase=error ---------------------------------> unreadSignal
  ├─ no goal + completed/interrupted -------------> unreadSignal
  ├─ goalStatus=verified --------------------------> unreadSignal
  └─ active/paused/verifying/notSatisfied/failed --> status refresh only

unreadSignal
  -> renderer exact workspaceKey + inactive-task guard
  -> setTaskUnread(true)
  -> task row blue dot + Dock badge
  -> collapsed workspace aggregate dot
```

`task_status_changed` It's just a state-of-the-art event and no longer implies "new completion". Only Host is observing authority. `SessionSummary.phase + goalStatus` It's in the back. `unreadSignal` It's not like you can create unread. Same thing. task-index Patch with snapshot returns up to one broadcast with a signature, renderer reserve, etc.

Workspace Aggregation from Full regular-task Membership Calculator `hasUnread`, and then crop to the current page break window. A blue dot of size/collapsed workspace displays the size/colour of the name and the area of operation; Expanded workspace does not show aggregate points and does not execute any unread mutation.

## Unread clear sequence

```text
select task
  -> activate exact workspace tab / resolve workspaceIdentity + remoteSessionId
  -> read membership.unreadAt from current task query row
  -> apply renderer overlay { unreadAt: undefined }
  -> setTaskUnread(unread=false)
       ├─ success: reconcile tasks-index membership; remove overlay
       └─ failure: remove overlay; refetch membership; warn through UI logger
  -> set activeTaskId
```

Overlay just describe `unreadAt`. In a successful response. `updatedAt/status/title` Do not participate in the activity merger, so blue points do not change the sorting. Repeat the selection of the read tasks, such as the charade, and write them without meaning.

## Activity and Sorting Order

Project / Timeline (including desktop and Web remote control) uses two layers of coparator:

```text
The first level: running status
  prewarming/running --------------------------> before non-running tasks

Second level: sorting within the level
  running tasks -------------------------------> createdAt DESC, taskId tie-break
  non-running + Created -----------------------> createdAt DESC, updatedAt DESC
  non-running + Updated -----------------------> updatedAt DESC, createdAt DESC
```

Operating layer is prohibited. `updatedAt` As tie-break. Two tasks, even if created in the same millisecond, must be stabilized `taskId` Winner, otherwise the current events may still be created by sub-order keys. Move task into the running layer when entering running; The position remained stable during running; Enter completed/error , and then drops by the current non-run sorting rule.

```text
new PermissionRequested / userInput request
  -> projection pendingInteractions changes
  -> record.lastActivityAt bumps once
  -> sessions-index upsert
  -> running task stays in its createdAt slot
  -> non-running task in Updated view may move row

refresh / SessionResumed / replay same request
  -> rebuild identical summary
  -> no activity bump, no reorder

rename / unread / pin / archive
  -> tasks-index membership/meta patch
  -> lastActivityAt preserved
  -> Updated order unchanged

new message / tool / turn lifecycle
  -> real session activity
  -> lastActivityAt advances
  -> running peers do not reorder
  -> non-running Updated order may change
```

Grouped View does not consume the sorting chain, continues the visible style of SQLite group itsem `sort_order` Decision of location.

### 2026-09-09: Backstage jobs integrated into the operational layer

Symptoms: Two sessions run a dynamic workflow run, two rows of sidebar follow the fast-changing position of run progress.

GEN: The members of the operating layer only press `phase ∈ {prewarming, running}` Adjudication, and workflow run is ** backstage work** - start the wheel-in-the-box parent session `phase` Returned `completedSuccess`Just... `hasBackgroundWork` For real. At the same time, each article `DynamicWorkflowRunProgress` Let's go. `onSessionEvent` Push! `record.updatedAt` (= `lastActivityAt`) and trigger immediately sessions-index Incremental frame (only) `ModelStreaming` Skipped. So both sessions fell on the button. `updatedAt` Sorts the non-operational layers, swapped by the frequency of the engine events. Backstage bash / Separatist `BackgroundTaskUpdated` It also pushes the activity time, but only shorter and quieter.

```text
engine RunEvent ──▶ DynamicWorkflowRunProgress ──▶ record.updatedAt = now
                                                   └─▶ sessions-index upsert (lastActivityAt)
UI: isRunning(phase) = false ──▶ Non-running layer ──▶ Sort by updatedAt ──▶ Swap the two lines
```

Decision: For operational level members read **`prewarming/running` or `hasBackgroundWork`** (desktop) `isTaskListRowActive` Cell phone remote control. `displayStatus === "running" || hasBackgroundWork`). `lastActivityAt` The semantics remain unchanged (still active fact and unread basis), except for the back-office session where you press in the running layer `createdAt` Fixed, exits the running layer after the backstage job and drops in the current preference. The circle icon still recognizes only `phase` (Boundary 5 remains unchanged). Option " Inclusion of run-time events in inactive events, no further progress " `lastActivityAt` It changes the meaning of "final activity" and makes the run-run sessions silent in the list.

### 2026-09-14: Workflow run (workflow run line)

Distinction: When the session hangs the dynamic workflow run, the sidebar changes only in sorting positions, without any visible indication, and the user is unable to distinguish between "what is running the stream and where."

Decides: sessions-index New Options for Summary `workflowActivity`(Article 4 run per session: running in the order in which it starts, followed by the latest; Every article contains `runId/toolCallId?/name?/status/stopReason?/startedAt?/phases[]/currentPhase?/agentsWorking`) by CLI Projection from the same snapshot `workflowRuns` + `backgroundWorks` I'll give it to you, sidecar. `TaskListRowActivity.workflowActivity`, desktop host `taskActivity`♪ Faraway control ♪ `WebRemoteControlTaskTarget` Three chains down together. Case status is derived only by control stream rules (run: current case running, entered done, remaining pending; Completed: entered done; errored: currently failed; Stopped: Current pending) `run.phaseNames`(by) `run-launched` The event is carried and the submitting party enters it from the causal chart), otherwise it degrades to the entered verse.

UI:`TaskListItem` / Grouped / Timeline / Remote Control Line Add a row under the heading "WorkFlow Icon + Mini Orbital Lamp + Current PHase Name", 32 ~ 52 (up to two rows per row +20 and the rest folded) `+n`). No change in the prefix 16px slot (error > unread > spinner) - Run lines are the second channel, not the fourth priority. Ended run** line** without clock\*\* folding: Rendering end maintained confirmed (256) lasting runId Gather, open the session to confirm that all of its then-overruns are over; Confirmation of the end of active session. Collapse project headers display pulse lamps (>1 in number) next to unread points, counting only run-runs. Click to run line = Selected Session + Open runpane (same jump as the compost).

Boundary remains unchanged: `hasBackgroundWork` (a) remains the basis for the sorting of the operational layer; `workflowActivity` Use only for drawing, not for sorting or unreading decisions. `summariesEqual` Include this field JSON Compare, case flip / settlement / changes in running agent numbers and therefore never be eaten by conflation; It doesn't make the list quieter -- every run-by-the-step event is moving forward. `lastActivityAt`(The equivalent of the field compared to the same sentence, the semantic of the 2026-09-09 trace). Virtualized list to `measureElement` High measured, estimated 32 only as the opening value. For more details. `docs/dynamic-workflow/presentation.md`「The sidebar run line」.

Cross End: `WebRemoteControlTaskTarget` Add Optional `hasBackgroundWork`(renderer from sessions-index typecar fill; Snipples of mobile phone photos are recorded, run even if they're still on the list. `displayStatus` The blogger adds that the photo is not changed, but also new. This is not the case with the old snapshot, which is considered a false.

## Restart Resume and Visible New Time Order

`activeTaskId=null` Not enough to reinstate the sentence. Recovering access must also read workspace store `draftFocusVersion` Default value `0` This is a new, visible attempt on the life cycle of the renderer. `startDraft` Each increment indicates that the user has selected a draft. This version only belongs to renderer-local Navigator, no access. sessions-index/tasks-index, and do not cross renderer restart durability.

```text
Cold start + normal activation workspace B
  activeTaskId=null, draftFocusVersion=0
  -> restore last-session(B)
  -> select old session (allow)

After cold start, click "New Conversation" of workspace A from B
  -> activate exact B by workspaceKey
  -> deactivate desktop workbench group
  -> reset pane layout to primary
  -> startDraft(B), draftFocusVersion: 0 -> 1
  -> B shell mount sees explicit draft intent
  -> clear last-session(B), skip restore
  -> activeTaskId remains null (required)
```

New entrance for all desktops (workspace row, global button, menu, Cmd/Ctrl+N, draft workspace selforator) must conceivably constrict to the same navigational service, which cannot be combined directly by leaf components. `activateTab + startDraft`. Service by `workspaceKey = workspaceIdentity?.trim() || workspacePath` Accurate positioning; `workspacePath` The same long-range workspaces cannot be erased from each other. last-session. Cell phone. `/remote` No recovery, no consumption group/pane localStorage Only along `web-remote-replayable` Bridge. workspace/task/draft Intentional navigation.

## Boundary restoration across the horizon

```text
desktop-continuous              web-remote-replayable
  sessions-index delta             snapshot / resume / gap resync
           │                                  │
           └──────── TaskListRowState ─────────┘
                    field-level reconcile
```

- Disktop continuous does not spell mobile replayable runback messages; Updates the activity directly after receiving delta.
- Mobile replayable replaces whole after full snapshot assembly; gap/resync Keep the previous file during the period, not on your own tasks-index Guess. running/attention.
- relay/main Keep it moving, don't keep it. task/session/sidebar Business status.
- permission/userInput Summary and other sessions-index Fields with topic restored, not used `task_meta_changed` Trigger membersship RPC.

## Error Handling and Log

- Unread writing failed: UI logger `warn`, cancel field overlay and disable the workspace membership query; Do not keep a permanent locally read false image.
- sessions-index gap/fault: To continue with existing owned-subscription resync; Don't go back to old Zustand runtime/ui map.
- Missing optional input field: unprocessed, old compatible producer/frame.
- Remote identity/service Could not parse precisely: using existing navigation failure protection, different from same `workspacePath` Guess another session.
- last-session Recovery: only when `activeTaskId=null && draftFocusVersion=0`; Visible draft has to be synchronized to clear precise workspaceKey . The endurance key and skips recovery.
- No new HF `info` Logs; frame/stream Details can only be diagnosed using the existing debug path.

## Cross-source job co-submission contract

Workspace line needs to be read differently tasks-index membership; It's... RPC and sessions-index Activity update is not in the same business. Each round ofjoin must capture the following three input versions:

```text
sessions-index {scope, logEpoch, seq, serviceGeneration}
tasks-index    {membershipVersion}
renderer query {requestGeneration}
                    │
                    v
             async membership join
                    │
      Any version change ──┴──> discard the old results, unclear stale, and automatically recalculate
```

- New infusion cannot simply be discarded while the same request for query signature is on the way; Must record the rerun intent.
- The old request can only be submitted if it still matches the situation review.
- `stale` (a) Can't afford a single lapse; Continuous inclusion must be visible, and old returns should not mark updated query as fresh.
- Revision only coordinates read Model, does not add a shared fire field or change SQLite scheme.
- (b) The submission door ban is the same as that of mobile replayable; Mobile's snapshot/gap Still only recovered by owning subscription.

## Tests and evidence

### Modules/components

- sessions-index schema/projection: phase, attention counts, request/resolution, snapshot/cold hydration, equal value replay no new activity;
- #Down protection: activity and membership press own job #tasks-index \_Other Organiser phase/lastActivityAt;
- indicator: error/unread/running Precedence and coexistence;
- Unread navigation: judging from query row, optimistic clean-up, successful reconciliation, failure rollback/refetch, workspaceIdentity/remoteSessionId (b) Accurate route;
- Unread creation: Normal final/Goal verified/error Generate a visible signal, Goal intermediate terminal with resume/status-only (a) The event does not occur;
- Workspace aggregate: close up, page break unread, multiple unread-by-line clean-up, pinned/archived Crop and workspaceIdentity Segregation;
- Ordering: Running is always before it is not running; Multiple Running Presses `createdAt` Rewind and `updatedAt` (b) Not to be re-allocated; Return to user selection after task is finished Created/Updated Order; title/unread/pin/archive (a) Not re-align; This post is part of our special coverage Global Development 2011.
- restart/new-draft: Not currently workspace has been persisted last-session , workspace rows to keep draft; Normal activation is still back; Visible new exit activity group, reset pane; Same path difference workspaceIdentity Segregation;
- static guard: TaskListItem/navigation No more reading four legacy sidebar fact Maps.

### E2E Cut the branches.

- desktop `desktop-continuous` As full representative: backstage running displays spinner, permission/userInput Displays antention, error displays a red state, clicks unread clear blue dots and does not jump in order.
- TSL18 Use E2E-only Membership Gate tasks-index `listTasks` Return package: confirm runningrow and spinner, start and confirm old membersship refresh is on the way, stop `completedInterrupted` Released the old package; Waiting eventually for workspace query to re-fresh and assert that the release window has not re-emerged. gate Only `VITE_PIXCODE_E2E_STORE_BRIDGE=1` Passed `window.__testActions` Exposure, not into normal production renderer.
- Goal only `ordinary terminal / notSatisfied / verified / cancelled / error` , do not use the queue kind, provider, split screens as a flute.
- Desktop rep: workspace B first last-session, "New Dialogue" from a workspace line that clicks on B, affirming that draft intends to win and no old session returns; Separate Normal Activation B is still active last-session.
- mobile `web-remote-replayable` Just prove it. snapshot/gap Same after recovery phase/attention/unread Projection matches and verify workspace isolation.
- Not fully listed with queue, compact, fork, subagent, screen, model/provider, theme/locale; These dimensions do not change the field owner and are protected by the unit/existing example.

## Non-target

- Do not delete Zustand package or the whole `pixcodeSessionStore`.
- No, I don't. pin/archive/group/unread Organisation sessions-index.
- Do not place the complete text in the list.
- Do not rewrite the tab list list virtualization, search, group drag or global notification system.
- Do Not Delete last-session (b) Refreshing resilience; Only the "permissible restoration" and "user visible new" states are split into two determinable states.
- No change. desktop/mobile It's a whole lot of work. owner/lease Or command queue.

## Order of implementation

1. Pre-negotiation/simulation, row/indicator/unread Failed and restart/new-draft Examples are used to fail existing wrongs.
2. New navigational service with a concentrated display, Jean. `draftFocusVersion` Stop last-session Restore, and exit single-spacetop group/ reset pane.
3. Increase lightweight supply, and cross CLI → shared → services → UI sessions-index.
4. Create field-owned Row protection and field level optimistic training, migration sorting with TaskListItem.
5. Move the task selection clean unread and remove the reading points for the four legacy sources in the sidebar; Delete Deaths Only After Quoting Zero action/type.
6. Add desktop E2E Resumes the contract with mobile replayable to perform typecheck, lint and related tests.
