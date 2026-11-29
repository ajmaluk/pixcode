# Scheduled Task Edit Status Display

## Goal

After a scheduled task enters the edit page, the `Settings` tab needs to show the current task status at the top of the form, so the user can confirm whether the task is still running before changing its title, schedule, and instructions.

The E2E tests for the monthly interval and annual month/day pickers use a local Personal Provider and do not depend on account entitlements. These two cases must not seed a fake OAuth identity, so that a real control plane rejecting a fake Token does not cover the form with a login-expired dialog. The tests still click controls through a real WebDriver; they do not bypass the dialog or relax clickability assertions.

## Language Sync for the Default Title on the Create Page

When a new scheduled task is created without a template draft, the Task title uses the localized default title for the current interface language. After the user switches between Chinese and English on the create page, an input that still holds that automatic default must switch to the target language immediately, so the title does not stay in the old language while the rest of the page copy has already switched.

- Only the default title auto-filled by the create page is synced; titles the user edited manually, titles passed in from More ideas templates, and titles of saved tasks are user data and must not be overwritten when the language changes.
- Syncing the default title is not a user edit: it must not mark the form dirty, must not trigger the unsaved-changes return confirmation, and must not reset the prompt, schedule, project, model, or reasoning level.
- This behavior is shared by `AutomationEditView` between desktop and regular Web; it does not touch the scheduler, task persistence, or the mobile `/remote` replayable path.

## Anchor Semantics for Minute Intervals

When the user says "every N minutes", the product semantics are to start counting from when the task was created or its schedule was last modified; it must not fire early on standard cron wall-clock minute ticks. `*/N * * * *` is still stored as the compatibility display expression, but the schedule must also store `unit = minute`, `interval = N`, and `anchorAt`, and must compute times authoritatively from `scheduleRule`.

```text
11:46 create "every 10 minutes"
  -> anchorAt = 11:46
  -> first run = 11:56
  -> next runs = 12:06, 12:16, ...

not:
11:46 create -> cron wall-clock tick 11:50
```

- When a task is created, `anchorAt` takes the time the service layer actually receives the create request.
- When the schedule is changed to "every N minutes", `anchorAt` resets to the time of this modification, and the first run is N minutes later.
- When the scheduler polls or dispatches late, subsequent runs still advance from the same `anchorAt`; they must not accumulate drift from the actual dispatch time.
- Other fixed-time daily, weekly, monthly, and yearly rules continue to use local calendar time; their wall-clock semantics do not change.

## Compatibility Cron for Custom Monthly Intervals

"Every N months" is expressed by `scheduleRule = { unit: monthly, interval: N, ... }`, and `scheduleRule` is the authoritative fact for computing the next run time. The month field of a five-field cron can only use `1-12`; an arbitrary N cannot be written directly as `*/N`. For example, writing "every 29 months" as `*/29` fails at the cron validation stage of `AutomationService.create`.

```text
UI: every 29 months on day 1 / 15 / 16 at 09:00
      |
      +-- cronExpr ----------> 0 9 1,15,16 * *   (legal monthly candidate expression)
      |
      +-- scheduleRule ------> unit=monthly, interval=29, monthDays=[1,15,16]
                                      |
                                      v
                           authoritative next-run calculation
```

- The compatibility cron for a custom monthly rule always uses `month = *` and keeps only the minute, hour, day of month, or first weekday; the monthly interval is not encoded in cron.
- Create and update must still store `scheduleRule` at the same time, and the scheduler continues to compute the real trigger time from `scheduleRule`; it must not dispatch at the monthly candidate frequency of the compatibility cron.
- Management-page cards and the edit-page summary must display from `scheduleRule` first; only when an old record lacks `scheduleRule` do they fall back to parsing `cronExpr`. Therefore "every 30 months" must not be shown as "monthly" because of the compatibility cron's `month = *`.
- This rule supports the full interval range allowed by the UI and does not generate an illegal cron for `N > 12`; desktop and regular Web share the same builder, and mobile `/remote` adds no independent scheduling logic.
- `scheduleRule` is a domain fact. Before writing to the database in create / update, `AutomationService` must validate that `interval` is a positive integer, that hour and minute are in range, and that the date fields required by the unit are present; a monthly rule allows an interval of at most 1200 months. An illegal rule must be rejected as a whole; the computation function must not silently round it, fill in defaults, or return `null`, otherwise it would persist an active task that never has a `nextRunAt`. A legal 1200-month boundary must still be able to compute the next run instead of being cut off early by the search limit.

## Schedule Echo for Session-Sourced Tasks

The editor must decide whether to take over the schedule rule based on the task's source, not on whether the current cron happens to be parseable by the UI builder. A task with a non-empty `targetTaskId` counts as session-sourced: even if the rule is a parseable minute interval such as `*/10 * * * *`, the edit page shows only a read-only "Custom" row, without frequency controls, a schedule icon, or a next run time, and does not open the custom repeat dialog.

```text
open existing automation
          |
          v
targetTaskId is non-empty? ---- no ----> UI schedule builder
          |
         yes
          v
read-only "Custom" schedule
          |
          +-- edit another field --> preserve cron + scheduleRule unchanged
          |
          +-- remove schedule -----> empty schedule
                                          |
                                          v
                                 UI schedule builder
```

- The session-source determination uses only `targetTaskId`; it does not depend on cron visualization capability or `scheduleRule` content.
- If the read-only schedule has not been deleted, saving other fields such as title, instructions, and model must preserve the existing `cronExpr` and `scheduleRule` unchanged; simply opening the page and going back must also stay clean.
- Only after the user deletes the "Custom" row does it switch to the standard UI scheduling flow, where the schedule can be set again with UI-supported rules.
- UI-sourced tasks are unaffected; the same minute cron is still echoed and edited through the existing builder.
- This rule affects only the desktop and regular Web edit forms; it does not change the scheduler, the desktop continuous message flow, or the mobile `/remote` replayable recovery boundary.

## Status Source

The edit page shows read-only status only and does not change the lifecycle inside the form. Status determination reuses the list-page semantics:

```text
automation.lifecycleStatus / enabled
        |
        v
+-----------------------------+
| failed / completed terminal |
+-----------------------------+
        | no
        v
+-----------------------------+
| paused or enabled = false   |
+-----------------------------+
        | no
        v
+-----------------------------+
| active                      |
+-----------------------------+
```

- `failed` and `completed` take precedence over `enabled`, because they are terminal states.
- `paused` covers `lifecycleStatus = paused` or `enabled = false`.
- All other cases show `active`.

## UI Constraints

- The create/edit page shows a full title area below the breadcrumb and above the Settings/History tabs: in edit mode the main title is fixed as "Edit scheduled task", and in create mode it is "New scheduled task"; the specific task name appears only in the breadcrumb to avoid duplication. The main title style is `text-ui-xl font-semibold`. Below the main title is a dynamic subtitle: create mode explains configuring the run time, instructions, and run mode, and edit mode explains adjusting the same content; the subtitle uses `text-ui-base` and the secondary text color. Fixed copy must be internationalized.
- Shown only when editing an existing scheduled task; a new task has no persisted status, so this row is not shown.
- Use semantic tokens for the status dot and text: success for active, warning for paused, destructive for failed, and muted text for completed.
- The status row uses a compact form-field layout that wraps compatibly on desktop and narrow mobile Web screens.
- Status copy goes through i18n; it is not hard-coded in English or Chinese.

## Unsaved-Changes Return Confirmation

Before returning to the list, the edit page needs to check whether the form has unsaved changes. The dialog protects only fields that would be saved, so merely opening the page or switching to the History tab does not raise a false alarm.

```text
User clicks breadcrumb back
        |
        v
+-------------------+
| form dirty?        |
+---------+---------+
          |
    no    | yes
    v     v
  back  Unsaved Changes dialog
          |
          +--> X / overlay / Esc: close dialog, stay on edit page
          |
          +--> Discard: abandon local form changes and back
          |
          +--> Save: submit same payload as header Save
                    |
                    v
              save success? ---- no ---> keep dialog/page for retry
                    |
                   yes
                    v
                  back
```

Dirty comparison scope:

- Title, instructions, cron expression, end time.
- The `scheduleRule` of tasks not created inside a session.
- Model, mode, thinking level.
- Only fields the user actually operated on take part in the dirty comparison. Asynchronous normalization of model metadata, thinking level, and the cron builder after page initialization is system backfill and must not make "open then go back" trigger the unsaved-changes dialog.
- The first frame of editing an existing task must initialize the schedule form directly from the persisted cron, `scheduleRule`, and `endAt`; it must not render a default schedule first and backfill it through an effect. Callbacks produced by schedule controls mounting/registering are not user modifications; in particular, a custom schedule created inside a session must stay clean when the page is merely opened and left.
- After the user changes an operated field back to its initial value, that field becomes clean again.

```text
persisted automation ----> form initialization ----> runtime normalization
         |                                               |
         +-------------- initial baseline ---------------+
                                                         |
user interaction ----> touched fields -------------------+
                              |
                              v
                 compare touched fields only
                              |
                      equal / different
                       clean / dirty
```

## Top Action Display Boundary

The edit page's top actions converge by current tab:

```text
AutomationEditView
        |
        +-- Settings tab: Run now + Save + More actions
        |
        +-- History tab: More actions only
```

The `History` tab only views run records and does not carry form editing actions, so it does not show `Run now` or `Save`, avoiding the impression that the history list would also be saved or run immediately.

## Run History Navigation

"Jump to session" in run history is an explicit session deep link; it must restore both the target workspace and the target session, not merely close the Automations main view. Automations is a cross-project list, and the local workspace a historical task belongs to may no longer be among the current window's tabs, so the navigation entry first ensures the local workspace tab exists, then sets that workspace's active task.

```text
run history click(sessionId + workspacePath + workspaceIdentity?)
        |
        +-- existing matching tab --> activate tab
        |
        +-- missing local tab ------> add and activate local tab
        |
        +-- missing remote identity attachment --> reject, keep Automations visible
        |
        v
set target activeTaskId --> switch main view to chat
```

- Identity matching uses `workspaceKey = workspaceIdentity?.trim() || workspacePath`; it must not match a remote tab by path alone.
- When a local workspace does not pass `workspaceIdentity`, its tab may be reopened by `workspacePath`; this is UI navigation recovery. It does not create a new Agent runtime and does not change which workspace the session belongs to.
- If a remote workspace has no shared-host attachment already present in the current window, it must fail closed; creating a pseudo-remote tab based only on path or identity is forbidden.
- Only after the target workspace/session selection has been accepted by the navigation layer does it switch back from Automations to the chat main view; on failure it stays on the original page.
- This change affects only desktop/regular Web continuous UI navigation; mobile `/remote` does not expose Automations, and it does not change the `web-remote-replayable` snapshot, queue, or reconnect boundaries.

## Save and Run Immediately

`Run now` on the edit-mode `Settings` tab uses the current form as the only run configuration. On click it must first submit the same payload as `Save`, and only after the save succeeds run the same `automationId` immediately; it must not bypass the form and run the old automation snapshot from when the page was opened. If saving fails or the form is invalid, no run is triggered and the page stays in edit mode for correction.

```text
Run now click
  -> validate current form
  -> save current title / prompt / model / mode / schedule
       | failure -> stay on edit page, do not run
       v success
  -> runAutomationNow(existing automationId)
  -> stay on edit page
```

The combined save-and-run action stays single-flight; rapid repeated clicks must not submit the save twice or create multiple manual runs.

A manual run's execution identity must run from dispatch through to the terminal state; it must not reuse the session trace generated when the session was created:

```text
manual runId
  -> sendPrompt.traceId / inputId
  -> services activePromptInputIds
  -> terminal outcome.inputId
  -> settle run outcome + release manual claim
  -> dispose terminal subscription / claim heartbeat
```

The `createTask.traceId` of an unbound task represents only session creation and does not take part in claiming this execution. Dispatch exceptions must clean up listeners and heartbeat by the same `taskId + runId` subscription key; the terminal state accepts only events with `inputId === runId`, so an old execution round cannot wrongly close out the current manual claim.

## Immediate-Run Failure Notice and Session Ownership Diagnostics

When a session-bound task runs immediately, the Host first does `session/resume` on that session; CLI cold restore sends `session/requestRuntimePreferences(scope = runtime-materialization)`, and the App side reads the session row in `tasks-index.sqlite` to resolve the directory. When the session row's `host_id` ownership does not match, project storage refuses to load the directory, and the error bubbles unchanged along CLI → Host → RPC to the renderer.

```text
Run now
  -> host dispatchManualAutomationRun -> resumeTask(targetTaskId)
  -> CLI session/requestRuntimePreferences(runtime-materialization)
  -> project-storage resolveDirectories
       | session row host_id != local Host      -> warn branch=owner   -> project.host-mismatch.owner
       | session row host_id != project row host_id -> warn branch=project -> project.host-mismatch.project
  -> error message passes unchanged through Host / RPC to the renderer
  -> store recognizes the project.host-mismatch prefix -> hostMismatch
  -> toast "The task belongs to a different device and cannot run"

fork reservation: child session row inconsistent with parent session on host_id / root_path / forked_from
  -> warn branch=fork-parent -> project.host-mismatch.fork
```

Failure notice rules:

- When the error message contains `project.host-mismatch` (any branch), show "The task belongs to a different device and cannot run" (`automations.runNowHostMismatch`).
- Other failures still show "Failed to trigger run" (`automations.runNowFailed`); success and duplicate-trigger notices are unchanged.
- Only the notice changes; the ownership determination does not change, and a session with mismatched ownership is not allowed to keep running; session data is not repaired here.

Diagnostic logs: before each of the three throw sites, log one `warn` in the `project-storage` scope, emitted only on error and not entering high-frequency read paths such as `readTask`. Fields are `branch` (`owner` / `project` / `fork-parent`), `taskId`, `remoteWorkspace` (whether it is a remote workspace; the full path is not recorded), `rowHostId`, `ownerHostId`, `projectId`, and `projectHostId`; the fork branch additionally records `parentHostId`. The error code keeps the `project.host-mismatch` prefix, so searching by prefix covers all three branches.

## Run Count Definition

The "run count" on a scheduled task Card shows only the cumulative number of dispatched runs; it does not show `current count / max count`. `maxRuns` is still used for lifecycle determination of finite schedules, but not as the Card statistic's denominator, so a manual run is not misread as consuming a finite schedule's quota.

```text
scheduled trigger
  -> schedule run first dispatched successfully
  -> runCount + 1
  -> advance nextRunAt / maxRuns / lifecycle

run immediately
  -> manual run first dispatched successfully
  -> runCount + 1
  -> keep nextRunAt / maxRuns / lifecycle / manual claim
  -> release the manual claim after the turn reaches a real terminal state
```

- `runCount` counts the total number of schedule and manual runs first successfully accepted for dispatch; failed dispatches and misfire-skipped runs are not counted.
- A finite schedule must use an independent schedule dispatch count to judge `maxRuns`; using the display `runCount` to advance the lifecycle is forbidden. When a historical database is upgraded, the schedule count is initialized from the pre-upgrade `runCount`, and manual runs after the upgrade update only the cumulative display count.
- Duplicate or late success reports for the same manual `runId` must be idempotent and must not increment `runCount` again.
- A manual run affects only the cumulative display and `lastRunAt`; it does not consume a finite task's `maxRuns` and does not advance cron, enabled state, or lifecycle; the manual single-flight claim is still closed out by the real turn terminal state.
- The Card uses the `automations.runCount` copy uniformly on desktop and Web; both Chinese and English insert only the cumulative `count`.

## Dispatch Configuration Write-Back

When a scheduled task fires, the model, Think, and mode currently saved on the task must be written back to the bound session before the prompt is sent. The model first atomically updates the runtime and conversation projection through V4 `switchModelConfig`, then explicitly converges Think on the target model, and finally converges the permission mode through `switchCollaborationMode`. Going through legacy `session/setModel` first is forbidden; otherwise, when the runtime has already switched, the write-back may return noop and the session toolbar would still show the old model.

```text
automation dispatch
  -> V4 switchModelConfig(model + think + runtimeModel)
  -> V4 state.updated.config
  -> V4 switchModelConfig(target think)
  -> V4 switchCollaborationMode(permission mode)
  -> send prompt
```

- This guarantees only that this trigger uses the task's currently saved configuration; it does not migrate or repair historical task data.
- Desktop `desktop-continuous` continues to consume the conversation projection; mobile keeps the `web-remote-replayable` command/snapshot recovery boundary.
- The entry point for manually switching models in a regular session and the existing `setModel` compatibility path are unchanged.

When editing a scheduled task and switching the model, Think must be reconverged according to the target model's capabilities; the source model's saved value must not be carried over. Saving is not allowed until the target model's metadata has finished loading; a load failure must enter a non-submittable failure state with a retry option, and must not be interpreted as "Think not supported". When Think is supported, save the validated target level; when Think is not supported, the update must explicitly send `thoughtLevel: null` to clear the old value. The field must not be omitted, because `undefined` in an update means "do not modify", which would leave a level such as the old model's `max` in place and trigger `Unsupported reasoning effort` on the next dispatch.

When the saved model is not among the currently issued candidates, the editor's model trigger continues to show that historical model name; after the menu opens it shows only the currently issued candidates and does not add the historical model back to the menu. This rule changes display only; it does not change the existing candidate source, form validation, saving, dispatch, or runtime model resolution semantics.

The scheduled task editor's Think capability display must use the same provider model metadata as the session composer. When the target model's metadata explicitly declares reasoning levels, that level set is the authoritative source for display and save validation; the old workspace runtime catalog may serve as a compatibility fallback only when metadata is missing. When the runtime preview has not returned yet, has not projected a `thought_level`, or returns a non-empty old level set inconsistent with the metadata, the metadata levels must continue to be used; an old projection must not override the new model capability already adopted by the composer. Only when neither the provider metadata nor a successful preview has levels is the Think control hidden and the task saved as a no-Think model.

```text
select target model
  -> provider model metadata (same source as conversation composer)
     -> Think options available -> render target levels immediately
     -> no Think option         -> keep control hidden while preview resolves
  -> load target runtime preview
     -> pending                 -> disable save
     -> options match metadata  -> validate/persist metadata thoughtLevel
     -> stale options conflict  -> retain metadata levels for composer parity
     -> no runtime option + metadata options
                                -> retain metadata levels for composer parity
     -> metadata unavailable    -> fall back to runtime thought levels
     -> no option from either   -> persist thoughtLevel: null
     -> failed                  -> disable save and expose retry
  -> next dispatch uses target model without stale Think
```

## CronCreate Turn Ownership Boundary

A scheduled task session must not recursively create scheduled tasks. The current permission criterion uses only the `automationId` explicitly passed in for this turn by Host admission; if a compatibility entry still retains an `automation-*` run id, that run id is used only as a fallback fact for this turn's automation status. `sendText` no longer queries task metadata and does not guess this turn's ownership from a `cronAutomationId` saved in session history. The old fail-closed strategy of "inject a `CronCreate` denylist into a regular prompt when the ownership query fails" is deprecated.

```text
Host admission
      |
      +-- automationId / automation run id present
      |       -> automation turn
      |       -> deny CronCreate + CronUpdate + CronDelete
      |       -> keep CronList + CronPauseSelf (current automationId only)
      |
      +-- no current-turn automation fact
              -> explicit user turn
              -> hide CronPauseSelf
              -> do not query task metadata
              -> do not inherit historical cronAutomationId permissions

Cron mutation tool execution
      -> executor marks current automation turn + passes loop automationId
      -> CronCreate / CronUpdate / CronDelete handler: reject
      -> CronList handler: allow
      -> CronPauseSelf handler: pause context.automationId only; reject when absent
      -> otherwise CronCreate additionally checks bound session
             -> automation/checkTaskBinding(targetTaskId)
                    -> workspace-scoped EXISTS query
                    -> bound: reject
                    -> unbound: automation/create
                    -> -32601 Method not found
                           -> compatibility fallback: automation/list
                           -> filter targetTaskId in current session
                           -> bound: reject
                           -> unbound: automation/create
                    -> other query failure: reject create only
```

- The three write tools have two independent guards: the provider request first hides `CronCreate` / `CronUpdate` / `CronDelete`; even if an old entry point or an abnormal provider bypasses the visibility filter, the tool executor still passes this turn's automation fact to the handlers, and all three handlers must reject before calling `AutomationPort`. `CronList` is a read-only query and remains callable in an automation turn. `CronPauseSelf` can pause only the task this turn belongs to; see [automation execution-round self-pause CronPauseSelf](#automation-execution-round-self-pause-cronpauseself).
- For a regular turn, `CronCreate` is additionally validated by `AutomationPort` through the dedicated `automation/checkTaskBinding`, which checks whether the current session is already bound to a task. The Host performs the `target_task_id` existence query only within the current workspaceKey and does not read or serialize the full automation list; therefore damaged display fields of a historical task, such as title, model, or permission mode, can no longer break the new Host's ownership determination.
- When a new CLI/bootstrap connects to an old Host, the old Host explicitly returns JSON-RPC `-32601 Method not found` for `automation/checkTaskBinding`. That error means only that the capability does not exist; it must fall back to the `automation/list` the old Host supports and judge the binding relationship only by the current `targetTaskId`; if the fallback list query fails, the state is still treated as unknown and creation is rejected. Database, transport, timeout, and protocol validation errors other than `-32601` continue to fail closed, and `automation/create` must not be sent, so a real fault is not misjudged as "unbound". This is a different boundary from V4 `sendText` not querying task metadata, and the two must not be conflated into the same "ownership query".
- When the automation repository reads a historical `mode`, it must accept only currently supported permission enums; blank or unknown values are treated as unset, so a single old record cannot fail protocol validation for the whole `automation/list` batch. Create/update writes are still rejected for illegal values by strict types and the protocol schema, so no new dirty data is produced.
- An empty `automationId` means this turn is a regular user session. Even if the bound session's task metadata saved a `cronAutomationId`, later user turns must not be permanently downgraded to read-only.
- Admission must pass the automation fact down with this turn's command; it must not guess it through an asynchronous metadata query. Therefore there is no intermediate state of "continue the prompt after a failed query but hide CronCreate".
- Desktop `desktop-continuous` and mobile `web-remote-replayable` both reuse this turn's admission fact; this convergence does not change shared-host attachment, command queue, or snapshot recovery semantics.

## Bash Internal Task Database Execution Boundary

`tasks-index.sqlite` is internal storage of the Host domain service, not a Bash API. The model should not read or write that database directly through Bash; automation definition reads and writes go uniformly through `CronList` / `CronUpdate` / `CronDelete` and `AutomationService`.

This version fully revokes the dedicated protection for the automation internal database on the general Bash execution path: it adds no OS sandbox, capability probe, `bwrap` / Seatbelt wrapper, or protected-resource protocol field, and it does not identify and reject database access based on the command string. The variable, cwd, script, symlink, and cross-platform expansion semantics of a shell cannot be reliably reconstructed by keywords or regular expressions; keeping heuristic checks would only create the false impression that a security boundary exists.

```text
Bash request
    -> preserve the existing generic Bash execution path
    -> ExecutionPort

AutomationService / Repo ---------------------------> internal database allowed
```

- `AutomationService` is the supported API for modifying task definitions, but that does not mean Bash has permission isolation from the database file; this version does not promise to prevent Bash from accessing `tasks-index.sqlite`, and command-string checks must not be described as a file-access security boundary.
- `ExecutionSandboxPolicy` keeps only Bash's original general sandbox configuration and carries no automation-specific resource information; the semantics of `dangerouslyDisableSandbox` must not be rewritten by the automation feature either.
- If a strong security boundary around `~/.pixcode` is needed in the future, a standalone cross-platform execution isolation design should come first, clarifying compatibility across desktop, Web remote control, macOS, Windows, Linux, containers, and remote workspaces, and then be integrated as a product-level capability; it must not be injected locally from the automation feature into all Bash requests.

## Recursive-Creation Constraint in the CronCreate Prompt

The tool description and prompt field description of `CronCreate` must require the model to fill in directly the business work to be done at each trigger; the prompt must not ask to create or configure a scheduled task again or to call `CronCreate`. This constraint belongs to the model tool contract; contracts and handlers do not guess natural-language intent with keywords or regular expressions.

```text
CronCreate description
      |
      v
model writes direct final-work prompt
      |
      v
AutomationPort.create

scheduled / manual automation turn
      |
      v
tool denylist: CronCreate + CronUpdate + CronDelete
kept tools   : CronList + CronPauseSelf
```

- The tool `description`, `modelInstructions`, and prompt field description use consistent semantics and explicitly forbid second-order scheduling.
- When the user gives a stop condition (for example, "no need to check again after the release succeeds"), `CronCreate`'s `modelInstructions` require the model to write the stop condition into the prompt and state "call `CronPauseSelf` when the condition is met". The execution round then pauses itself accordingly, without needing `CronUpdate` / `CronDelete`.
- No Chinese/English keyword table is maintained, and a prompt is not rejected at runtime for containing `CronCreate` or terms such as "scheduled task", avoiding misjudging diagnostics, documentation, and result-summary tasks.
- The hard boundary that actually prevents an automation execution round from modifying task definitions remains the turn-scoped mutation tool denylist; the model description must not be treated as a permission boundary. `CronPauseSelf` can pause only the task this turn belongs to; it cannot modify the definition.
- This constraint adds no desktop main, relay, or Host business state; desktop continues to use `desktop-continuous`, and mobile `/remote` continues to use shared-host attachment and the `web-remote-replayable` recovery path.

## CronUpdate Inside a Session

A regular user session may obtain the current workspace's task ID through `CronList` and then use `CronUpdate` to modify the same scheduled task definition. The update must reuse the existing `AutomationService.update` and automation record; simulating an edit through `CronDelete + CronCreate` is forbidden.

```text
conversation CronUpdate
  -> strict patch schema (id + synced title + optional definition fields)
  -> AutomationPort.update
  -> automation/update protocol (workspace injected by Host)
  -> AutomationService.update
  -> same automationId / targetTaskId / run history
  -> after this turn completes, show the same scheduled task result card (open details by automationId)
```

- Updatable fields are limited to `title`, `cron`, `prompt`, `recurring`, and `maxRuns`.
- Every in-session `CronUpdate` must submit a synced, non-empty `title`. The title must describe the task semantics after the update; when the schedule changes, the natural-language time phrase is updated in sync (for example, when `every 5 minutes` changes to `every 6 minutes`, the title must not keep `every 5 minutes`); when the prompt semantics change, the title must also be adjusted in sync. This constraint is mechanically validated at the Agent contract layer; it must not rely on the model deciding on its own whether to pass `title`.
- `recurring: true` means switching to an infinite loop, in which case the domain layer must guarantee `maxRuns` is empty: when the caller omits `maxRuns`, `AutomationService.update` automatically normalizes it to `null` and atomically clears any existing finite-count limit; explicitly submitting a numeric `maxRuns` is a contradictory combination and must be rejected before writing to the database.
- `maxRuns: null` may still be submitted only together with `recurring: true`. Carrying `maxRuns: null` with `recurring: false` or without explicitly submitting `recurring` must be rejected before writing to the database; a missing limit must not fall back to a one-shot task and be misjudged as completed.
- The input must contain `id` and the synced `title`; a patch missing the title is rejected at the Agent contract layer.
- The task must belong to the current workspace; the Host validates ownership with `workspaceKey = workspaceIdentity?.trim() || workspacePath` and returns an error when it is not found.
- An update does not change `automationId`, `targetTaskId`, workspace, session, model/provider/mode/Think, `runCount`, or run history, and is not responsible for pause/resume. Self-pause inside an execution round is handled by `CronPauseSelf`.
- Cron, finite counts, and lifecycle recalculation remain the responsibility of `AutomationService.update`; the Agent does not duplicate domain logic.
- When only `recurring=true` is switched, only the old `maxRuns` is cleared; if no `cron` / `scheduleRule` is submitted, the existing `scheduleRule` must be preserved (including authoritative intervals longer than 12 months) and must not degrade into a candidate calendar cron.
- `CronUpdate` is a workspace write operation and requires the same level of user approval and auditing as `CronCreate`.
- After `CronUpdate` succeeds, it shares the end-of-turn result card with `CronCreate`, showing the updated title and schedule summary; clicking it opens the task details by the original `automationId`. No card is shown on failure, cancellation, or while this turn is still running. Multiple Create/Update operations on the same task in one turn show only the final state, and a later successful Delete removes the card.

```text
CronUpdate recurrence patch
          |
          +-- recurring=true + maxRuns omitted --> normalize maxRuns=null --> clear old limit
          |
          +-- recurring=true + maxRuns=null ----> clear old limit
          |
          +-- recurring=true + maxRuns=N -------> reject before repo.update
          |
          +-- maxRuns=null without true --------> reject before repo.update
```

- The card is already the authoritative UI summary of the update result; after a successful `CronUpdate` call, the model gives only a brief text confirmation and must not repeat the title, time, content, and status in a `text` fenced code block or a pseudo file card.
- An execution round triggered by automation itself must not manage task definitions; that round must hide `CronCreate`, `CronUpdate`, and `CronDelete`, keeping only the read-only `CronList` and `CronPauseSelf`, which acts only on this turn's automation, so the task cannot modify or delete itself or recursively create tasks. The isolation scope must be based on the `automationId` or automation run id carried by this turn; the whole bound session must not be permanently downgraded to read-only merely because task metadata persistently saved a `cronAutomationId`.
- A new round actively started by the user in the same bound session is a regular user round: it must expose `CronUpdate` / `CronDelete` again and hide `CronPauseSelf`, allowing the task to be modified through the domain service; `cronAutomationId` is used only for ownership and display and cannot double as a tool permission.
- The supported modification paths for an automation definition are `CronList` / `CronUpdate` / `CronDelete` and `AutomationService`, with the domain service ensuring that cron, `scheduleRule`, `nextRunAt`, retry, and lifecycle are recalculated atomically. Directly editing `~/.pixcode/v2/tasks-index.sqlite` through Bash is unsupported behavior, but this version does not claim in the Bash handler, through command-text matching, that it can mechanically prevent it.

```text
same bound session
      |
      +-- scheduled/manual dispatch turn
      |     automationId/runId present
      |       -> hide CronCreate/CronUpdate/CronDelete
      |       -> keep CronList + CronPauseSelf
      |
      +-- later explicit user turn
            no automationId/runId
              -> expose CronUpdate/CronDelete
              -> hide CronPauseSelf
              -> update through AutomationService
              -> supported path does not write tasks-index.sqlite from Bash
```

- This tool adds only in-session write capability; it does not change the message flow, snapshot, queue, or owner semantics of desktop `desktop-continuous` and mobile `web-remote-replayable`.

## Pausing Bound Tasks When a Session Is Archived

Status: archive linkage is implemented. For specific run coverage and unverified items, see the [AAP acceptance record](testing/conversation-session-e2e-coverage-matrix.md#historical-acceptance-record-2026-09-15).

When a session is archived, the original Source updates the archive flag and pauses the associated scheduled tasks in the same SQLite transaction. The user can later actively enable a task again and continue executing it in the original session.

### Association Scope and State Changes

- Association is based on the original Source, the full `workspaceKey`, and `targetTaskId`. `workspaceKey = workspaceIdentity?.trim() || workspacePath`; matching must not be based only on task ID, directory, project grouping, or the single `cronAutomationId` used for session display.
- Pause all scheduled tasks bound to this session with `lifecycleStatus = active` and `enabled = true`, writing them as `enabled = false` and `lifecycleStatus = paused`. Tasks already paused, completed, failed, or deleted do not change state.
- Pausing itself preserves the schedule, `nextRunAt`, run counts, session binding, and run history. It does not delete the scheduled task and does not affect independent tasks not bound to this session or same-name/same-ID tasks in other workspaces.
- Manual single-item archiving, batch archiving, background auto-archiving, and existing tool and remote-control entry points use the same rule. Each entry point keeps its existing archive admission, candidate filtering, and failure semantics; background auto-archiving does not exclude a session because it has bound tasks.
- Pausing is triggered only when a session changes from unarchived to archived. Repeated archive requests, list reads, app restarts, and background rescans of already archived sessions must not pause again a task the user actively enabled. Only archiving after the feature takes effect is handled; historical archived sessions are not scanned or migrated.

```mermaid
stateDiagram-v2
    state "Not archived / scheduled task enabled" as Active
    state "Archived / scheduled task paused" as ArchivedPaused
    state "Archived / scheduled task enabled" as ArchivedActive
    state "Not archived / scheduled task paused" as RestoredPaused
    Active --> ArchivedPaused: archive
    ArchivedPaused --> ArchivedActive: user manually enables the scheduled task
    ArchivedPaused --> RestoredPaused: unarchive
    RestoredPaused --> Active: user manually enables the scheduled task
    ArchivedActive --> Active: unarchive
```

Unarchiving does not change the enabled state of any associated scheduled task. After the user manually enables a task in automation management, scheduling may continue even if the original session is still archived; the session stays archived and does not automatically return to the home page. Archiving again after unarchiving pauses the bound tasks that qualify at that time again.

### Commit and In-Flight Execution Boundaries

Archive linkage is completed by the authoritative end that writes the archive fact, not by the UI archiving first and then pausing tasks one by one. A single session's archive flag and associated pauses must be committed atomically and count as successful only after everything is persisted; a failure leaves no half-completed state of "archived but associated tasks not paused". Batch operations still return results item by item and do not expand to other Sources or workspaces. Scheduling enablement continues to be based on the scheduled task's own state; no long-term gate of "archived means execution forbidden" is added, and no polling compensation or pause-reason state is added.

Pausing blocks only later claims; it does not withdraw rounds already claimed, already in the session queue, or already executing. Each claimed round may still execute along its original path and is not copied or resent because of archiving; this does not promise that all execution stops immediately after archiving.

```mermaid
sequenceDiagram
    participant S as Scheduler
    participant A as Archive authority
    participant C as Original session
    S->>S: claim due tasks
    A->>A: persist archive and associated pauses
    S->>C: claimed rounds may still be delivered
    S->>S: later scans no longer claim paused tasks
```

Dispatch write-backs for in-flight rounds continue to record actual counts and times, but must not re-enable a paused task. If that round exhausts a finite count or reaches an end condition, it still closes out as `completed` under the existing rules; see [Race with scheduler write-back](#race-with-scheduler-write-back).

### Acceptance Checklist

Actual coverage of the following scenarios is governed by the AAP acceptance record. Races use explicit call ordering to control claiming, archive commit, and dispatch, without depending on fixed wait times.

| Scenario                                                                                                               | Expected result                                                                                                                                                                                           |
| ---------------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| A single session is bound to multiple enabled tasks, while paused, completed, failed, and independent tasks also exist | After archiving, all matching enabled tasks become paused; configuration, bindings, and history are preserved, and non-target tasks are unchanged                                                         |
| Unarchive, manually enable, archive again                                                                              | Unarchiving keeps tasks paused; after manual enabling they can be scheduled; archiving again pauses them again                                                                                            |
| Manually enable a task while the session is archived, then repeat the archive request, scan, or restart                | The session remains archived and the task keeps the state the user enabled; pausing is not applied again                                                                                                  |
| A session archived before the feature took effect still has enabled tasks                                              | Startup, refresh, and automatic scans do not pause retroactively; only unarchiving and archiving again applies the new rules                                                                              |
| Manual, batch, tool, and background auto-archiving                                                                     | All pause matching tasks when a new archive succeeds; existing restrictions on archiving while running, candidate scope, and per-item results are preserved                                               |
| Local and online remote have the same task ID, the same directory, or different workspace identities                   | Only bound tasks with a full identity match inside the original Source change; remote control continues through the existing attachment, and offline state does not rewrite a local task with the same ID |
| Archive commits first, scheduler claims later                                                                          | Paused tasks that were not claimed no longer trigger                                                                                                                                                      |
| Claim first, archive later, then dispatch; and input already queued or executing                                       | Claimed rounds may complete and are not claimed again later; write-back does not re-enable the task, and a finite task may become completed after exhaustion                                              |
| Archive or associated-pause persistence failure, partial batch failure                                                 | A single session's archive and pauses roll back together; non-target tasks are not wrongly changed, and batch results accurately reflect each item's success or failure                                   |

Existing coverage of pausing, self-pausing, and forbidding archiving while running cannot substitute for the linkage acceptance above. Linkage acceptance extends the existing archive E2E, preserves the desktop and mobile continuous/replayable boundaries, and adds no App business unit tests.

This change does not alter session deletion rules and adds no execution notifications, blue dots, or automation management UI. For archive entry points and routing constraints, see [Archive Management](superpowers/specs/2026-09-11-archive-management.md).

## Automation Execution-Round Self-Pause CronPauseSelf

When users create scheduled tasks they often give a stop condition, for example "no need to check again after the release succeeds". An automation execution round cannot see `CronUpdate` / `CronDelete`, so a pause tool `CronPauseSelf` that acts only on the task this round belongs to is provided: when the execution round judges that the stop condition is met, it calls it and the task stops dispatching on schedule; the task definition and run history are preserved, and the user can resume it from the list page.

```text
CronPauseSelf
  input  : {}            strict; the model cannot pass an id or specify another task
  target : ToolExecutionContext.automationId
             <- core RegularTurnLoopState.automationId
             <- Host admission (explicit automationId; restored from the run id prefix when a busy queue entry is promoted)
  output : { paused, id, message }
  policy : automation.pause / riskLevel low / no approval needed / sideEffectScope workspace / deferred
```

- The Host uses the explicit `automationId` first; when the payload lacks that field, it may be recovered only from the first segment of a canonical automation run `inputId`. The Host must pass the resolved `activeAutomationId` to Core. The busy queue stores only that canonical `inputId` as `sourceCommandId`, and after promotion it goes through the same resolution function again; pending events/projections add no second automation identity state. A regular user round must not recover this identity from historical metadata.
- The target identity has a single source: the `automationId` in this round's loop state. The executor passes it into the handler context; if the handler cannot read it, it returns PermissionDenied and does not call `AutomationPort`. The target is not inferred from task metadata, a `cronAutomationId` in session history, a queryId prefix, or a denylist fallback signal.
- The tool only pauses; it does not delete or modify the definition. Pausing needs no approval: it affects only the task this round belongs to, and the user can resume it from the list page.

### Visibility

| Turn type                                                    | loop `automationId`          | `CronPauseSelf`           | `CronCreate/Update/Delete` |
| ------------------------------------------------------------ | ---------------------------- | ------------------------- | -------------------------- |
| Scheduled-trigger run                                        | Yes                          | Exposed                   | Hidden                     |
| Immediate manual run                                         | Yes                          | Exposed                   | Hidden                     |
| Regular user round in a bound session                        | No                           | Hidden                    | Exposed                    |
| Round with only a queryId prefix or denylist fallback signal | No                           | Hidden                    | Hidden                     |
| Automation input guide merged into a running user loop       | No (follows the active loop) | Hidden                    | Hidden                     |
| subagent                                                     | No                           | Hidden                    | Per the original rules     |
| remote workspace                                             | —                            | Hidden (session denylist) | Hidden                     |

- Visibility is only the first layer; the handler's `automationId` validation is the hard boundary.
- `CronPauseSelf` is not added to the automation mutation tool list (in core, bootstrap, and Host). That list is hidden as a whole in an execution round, and core also uses "the whole list is in the denylist" as a fallback criterion for an automation round; adding it would make the pause tool invisible in execution rounds, and the three-item denylist issued by an old Host could no longer trigger the fallback.
- Cron tools for a remote workspace are uniformly hidden by the session denylist, and `CronPauseSelf` is added to that list as well.

### Conditional Pause

```text
automation/pause { automationId }        workspace injected by Host from the session
  -> AutomationService.pause(automationId, scope)
  -> UPDATE automations
       SET enabled = 0, lifecycle_status = 'paused'
       WHERE automation_id = ? AND workspace_key = ?
         AND lifecycle_status = 'active' AND enabled = 1
  -> changes > 0 ? { paused: true } : { paused: false }
```

- Only active and enabled tasks are paused. A task that is already paused, completed, failed, deleted, or not in the current workspace returns `paused: false`, changes no fields, and cannot turn a terminal state into paused.
- Pausing preserves `nextRunAt`, `runCount`, the schedule dispatch count, `targetTaskId`, and run history, consistent with pausing from the list page; resuming reuses the list page's `setEnabled(true)`. The list page `setEnabled` keeps its original semantics and is not changed to a conditional write.
- Pausing does not cancel the current round that is executing. After the tool returns, the model briefly explains the reason for pausing.

### Race with Scheduler Write-Back

The scheduler writes back dispatch results in an independent utilityProcess using its own database connection; the Host's pause write uses another connection. This round starts executing at admission, so `CronPauseSelf` (or the user clicking pause on the list page) may be persisted before the scheduler's `markDispatched`:

```text
scheduler (conn A)          Host (conn B)                    agent turn
claimDue: running=1
dispatch request ---------> CronRun -> sendPrompt ---------> admission, turn starts
                            <- admission resolved
<-- CronRunResult
markRunDispatch                                              model calls CronPauseSelf
repo.get / compute next     automation/pause <--------------
                            enabled=0, paused
markDispatched
  Old: unconditionally write active + enabled=1   => task is revived
  New: decide from the current row within the same UPDATE   => stays paused
```

The enabled-state fields of `markDispatched` read the current row within the same UPDATE and do not depend on an earlier `getRow` snapshot:

```text
lifecycle_status = 'completed'      if this dispatch reached maxRuns / endAt
                 = keep current     if enabled = 0
                 = 'active'         otherwise
enabled          = 0 if completed, otherwise keep current
next_run_at      = NULL if completed, otherwise the computed next run
```

- completed takes precedence over paused: when this dispatch has used up the finite count or passed the end time, the task still closes out as completed.
- A paused task still records this dispatch: `runCount`, the schedule dispatch count, `lastRunAt`, and `nextRunAt` advance as usual, and `running` is released as usual.
- A manual run's write-back does not change enabled-state fields and needs no adjustment.

### Compatibility and Display

- When a new CLI connects to an old Host, `automation/pause` returns JSON-RPC `-32601`; the tool returns it to the model as a regular error and does not fall back to another write interface.
- Pausing does not push list changes: the list page reads the latest state on mount and manual refresh, consistent with `CronUpdate` / `CronDelete`. In the session only a generic tool row is shown; no result card is added.
- Known limitation: the scheduler releases `running` after admission. When an execution round takes longer than the scheduling interval, the next run may already have entered the same session's queue; a later pause does not withdraw that queued input, and it still executes once. Pausing from the list page has the same limitation.
- No desktop main, relay, or Host business state is added; the message flow, snapshot, queue, and owner semantics of desktop `desktop-continuous` and mobile `web-remote-replayable` are unchanged.

## One-Shot Calendar Task Missing Its Target Minute

A five-field cron contains no year. When a one-shot task uses a fixed `minute hour day-of-month month *` expression and the creation process happens to cross the target minute, cron's next occurrence naturally rolls to next year. That situation must not be displayed or scheduled as a yearly recurring task.

When creating a relative-time task such as "in 5 minutes" inside a session, the model must write the relative minute count into `CronCreate.delayMinutes`; it must not guess the current time or convert it into an absolute cron itself. The Host's `AutomationService` uses `Date.now()` at request receipt as the anchor to generate a one-shot minute-interval `scheduleRule`, so `nextRunAt` equals exactly the receipt time plus the relative minutes; it also generates a fixed calendar cron as a compatibility display field, but scheduling follows `scheduleRule`. For an absolute calendar schedule, pass `delayMinutes=null` and use `cron`.

```text
"remind me in 3 minutes"
        |
        v
CronCreate { delayMinutes: 3 }
        |
        v
protocol relativeDelayMinutes=3
        |
        v
AutomationService: Date.now + 3min -> one-shot minute scheduleRule
        |
        v
persist cronExpr / nextRunAt
```

```text
recurring=false calendar cron
              |
              v
      compute previous / next
              |
      +-------------------+------------------------+----------------+
      | age < 60 seconds  | age 60s..5min         | otherwise
      | next rolled year  | next rolled year      |
      v                   v                        v
  due immediately     reject before write      keep next run
      |                   |
      v                   v
 dispatch once        retry with delayMinutes
 -> completed         or a confirmed future cron
```

- Applies only to finite-count tasks; a yearly schedule with `recurring=true` keeps its original semantics.
- A window under 60 seconds covers only cases where permission confirmation or a tool call happens to cross a minute boundary; beyond that window, a wrong past time must no longer be treated as an immediate task.
- Within the original 5-minute missed-target recognition window, the service layer rejects a stale target without writing to the database, and relative requests should use `delayMinutes` instead; outside the window, a year-less cron alone cannot distinguish a "stale time" from "the user explicitly specified next year", so croner's normal future-time semantics are kept.
- One-shot tasks normally scheduled in the future, `scheduleRule`, and recurring tasks are unaffected by this protection.
- Dispatch, run locks, and result write-back still go through the original scheduler / host path; no second timer is added.
