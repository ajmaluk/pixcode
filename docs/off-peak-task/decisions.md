# • Record of decision-making (A/AC.254/5/Add.1 and Corr.1). ADR Scroll)

> 2026-10-21 Revision: Close automatic patches. Queuing expired, running 3102 and leaving unvoted tasks behind failed to stop; Create, Continue or try again for new votes only. The following historical exchange of votes was designed by [Technical design § 4.6](./tech-design.md#46- Ticket expired to stop automatic number picking 2026-10-21) Replaced.

> ** State: history ADR, function achieved. ** The present document is being maintained on time as D1–D44 the program evolves and the early entry does not return to the final program; The word "decided" indicated only the conclusion at that time. Current behavior by `spec.md`,`tech-design.md`, `implementation-notes.md` And the code is in place, Scheduled. Automation It is still an area of independence.

> Grilling session output. Each decision-making: background options Conclusions. OPEN = Undetermined.

### Current Code Reading Index (2026-07-23)

- Service-end interface to D26/D39 Whichever: `availability → POST /ticket → POST /ticket/status → messages → settle`; D25 It's... register/per-task GET It's a historical shape.
- The official code for invalids is... `400/3102`;`3001` Saves only in a scroll release compatible with history statement for adapter.
- Create level D39 Availability Snapshot + `POST /ticket` 3103 is the applicable rule; D36 It's... `limit.max_tasks/sliding_window` & Local createdAt The count has been deleted from the end client.
- D44 Not explicitly accepted D11/D27 It's... Off-Peak Specialized approval status machine: permission/elicitation Only ordinary session. Convergence is maintained. `running`, same autoturn continues idle-plan overlay.
- D33 per-turn Overlay achieved; Automatic turn-up backup user program will drop after returning to the user's resident model.

## D1 Fee model (established 2026-07-09)

**Conclusion: Free pool. The concept of "balance" does not exist in the product context, the balance is disabled, and the client has a zero balance logic. ** Quotas by rank at creation lite:1 / pro:2 / Max:3 See D5 for specific syntax.

Original analysis:

PRD Paradox: Predefinition v1 goes free pool (codingplan+)lite:1/pro:2/Max:3), v0.2 A new full chapter was added and the entire chapter was removed. Existing coding plan is a quota system `GET /api/monitor/usage/quota/limit`, percentage), the client does not have any balance API.

- A (recommended): v1 Free pool + grade quota, balance-protected whole chapter not done, client-to-client zero balance logic.
- B: Free pool + read-only display balance.
- C: Full balances secured (new balance required for service end) API + After every call.

## D2 Real Time Window (decided 2026-07-09)

**Conclusion: Service-end downwindow list, client-read-only cache. Window API Don't be precise until you're ready. ETA, display only the "Next Free Window" level of the file.**

> Already D21 Replace (2026-07-10 document comments consensus): no list of windows is issued, and the client has no concept of a window, which is replaced by an interfacing command interface.

Original analysis:

PRD Three calibre fights: maas summit 14-18 inverted (the remaining 20h is all idle, "Tonight 22:07" narrative crash)/ Setup page preset 22:00-06:00/ "Maas consistent, needs to be verified".

- A (recommended): service-end downwindow table (v1 may be the service-end configuration code) and client-only reading caches; None API I didn't do "predict the start" exactly. ETA.
- B: Client-end hard-coded preset.
- C: Push the maas peak back.

## D3 Window boundary syntax (decided 2026-07-09)

**Conclusion: access threshold. The window only controls when it is allowed to start, running and running to the end. Cut off: window_paused state, "Depleted N Subwindow", "window end fast running" and "window pause" notice.**

Original analysis:

The section "Window end uncompleted paused snapshot bottom window continues" has been crossed, but the full text is still scattered in the window_paused state, "Depleted N subwindow" and "Not lost due to interruption". Hard border = to be resolved mid-run Kill (what about running) PRD Achieving the highest-cost piece.

- A (recommended): A threshold system of access — the window controls only "when it is allowed to start" and runs to the end; Cut the window_paused.
- B: Hard Border System - Window End Force Suspend + Run (PRD Original language.
- C: Soft boundary — no new launch after window closes LLM Call, close and pause and run down the window.

## D4 Hibernation (established 2026-07-09, low priority)

**Conclusion: A manual "stagger" switch is provided in the settings, and no automaticity is performed during this period. powerSaveBlocker Connect, don't look. Keep the "Put In" education card.**

Original analysis:

PRD Make it clear "not to stop the system from sleeping" and just set up a card to put the user to sleep. macOS The default idleness of sleeping is 22:00 window-to-point machine is asleep, the mission is never running, the core commitment is not valid. Electron `powerSaveBlocker.start("prevent-app-suspension")` A line of free-standing hibernations (indefensible covers, the plug-in + cover proposal remains). Existing cron scheduler for sleeping windows is a sskip policy, with the synonym of idle tasks being the opposite.

- A (Recommended): Existence queued/running Open during a idle task powerSaveBlocker, set to close.
- B: Compliance PRD I don't want to stop hibernation (the acceptance rate is probably not going to make it last night).
- C: Insomnia during running only (the window is missed while waiting in line).

## D5 Task Identity = Delayed Sending on Dialogue + Queue Lock (scheduled 2026-07-09)

The inactive mandate is not an independent entity, but a "a delay in a dialogue" (new dialogue, renewable dialogue). Queue the dialogue contact locks and allows "cancellation/ immediate execution" without drifting the context. Window-to-point executes the dialogue status at the time of submission (resumed dialogue = resume this session sends queues prompt).

## D6 Quota: Tier abolished, number of service end-line tasking (established 2026-07-09)

PRD It's... lite:1/pro:2/Max:3 And "up to 1/24h per person" is all invalidated. ** Service-end uniform limit to the number of tasks (non-final) scheduled per user**, which is a service-end strategy, with the client processing "Creation rejected (up to maximum)" only.

> For amendments, see D18: upper limit issued by service\*\*, local client mandatory, not to go per-create Accuracy interface.

## D7 Local movement control: strict serialization (decided 2026-07-09)

The inside of the window runs only one mission at a time in the order of entry, and then the next. Do not worktree isolation (naturally avoids workspace and writes). Cross workspace is also a serial (app level unit executeer).

> For amendments, see D18: queuing logically to the service; The sequence is downgraded to "executive strategy" - only one is tried/executed at the same time, preserving the effect of workingspace and writing, but it is not queued. Already D20 Overruled: The client does not make any concurrent restrictions and the amount is determined by the end-of-service schedule.

## D8 fully automatic = bypassPermissions, do not touch guit (decided 2026-07-09)

Full AutoMap Existing `bypassPermissions`, sensitive pause map + existing notification_request notification link. Instead of a file system sandbox, delete "compulsory sandbox" to "auto-approval" all operations. Do not do autoget baseline, keep PRD"Proposal first a clean version" alert, leaving responsibility to users.

## D9 Missing window = Descending (established, semantic inference)

Queued jobs are inside windows because apps are not open/ machines are not scheduled to sleep keep queued and wait automatically for the next window without user action. Note: With existing automation schemer misfire-skip(`MISFIRE_GRACE_MS` Note skipped does not run) semantics the opposite, while the task schedule path cannot be reused.

> D21 It's natural: there's no window to miss, and once it's restored, you'll continue with the questioning and dispatch as long as there's a queued mission.

## D10 Notification Action button = macOS best-effort, main path applied (decided, project fact)

Electron Notification actions only macOS Also need to sign + the user notification style is "Alarm" to display; Banner flashes through. Three buttons (approval/denial/cancellation) only macOS Increased, **Authorative Interactive Path is applied** (Purpose state bar + operation button for dialogue details page), with notification clicks skipping the dialogue. Reuse Existing `desktopNotifications.ts` The link.

## D11 Fee execution mode = freetime exclusive Provider(idle plan) (2026-07-09)

> **Accomplishment status amendment (2026-07-23)**: idle plan per-turn (b) Injection achieved; This section deals with post-mission application users provider/The spin-off rule for the package quota hint was not adopted by the final code and has been adopted by D44 Cut it off clearly.

Landing form of "free pool":** use a user-unvisible exclusive provider (idle plan, similar to the Start plan mechanism) when performing a free-time assignment in a window**. The derivative rule:

- Upon approval of the sensitive suspended mission** continues**, but continues** does not allow the use of idle plan** to switch to the user's own fee provider. Approval for interaction must be explicit "continue to use your own package quota".
- queued state of "immediate execution" is the same: out of the team, with the user's own provider.
- Comments confirm (2026-07-10) + D27 Refinement: the trigger for a user program is "the user takes the initiative to keep it going/take over" — approval for sensitive operations, immediate execution, initiative to supplement the program; ** Rejected and Skipped = Rejected + Continue to keep idle plan**D27). Switches are pure client logic and the service is not felt.
- To be validated: existing mechanism for mid-course transition of session provider (reference) chat-model-change-notice) Is it possible to cover the running scene?
- (old) OPEN By D15/D26 Deciding: active 3h time box + automatic running.)

## D12 Sidebar "In Progress" Grouping = per-workspace Presentation (decided 2026-07-09)

Only the idle tasks of the current workspace can be pooled, with the automation main view. Schedule continues to be an application-level global serial (D7), displaying and dispatch decoupling.

## D13 Multi-end boundary = desktop launch, cell phone read-only (decided 2026-07-09)

(a) Launch entrance (moon switch) and sensitive approvals only at the desktop end; A mobile phone is automatically read only visible icons/groups through the existing replayable link, without special features and without blockage.

## D14 Redefinition of " Desired completion time " field (decided 2026-07-09)

Cut the user's third-tier option (next window/24)h/48h) and due reminder. The submission of the bullet window shows only ** the read-only "expected start time" = the next window returned from the service-end window table; If you are already in the window at the time of submission, you will run the current window task immediately (when it is time for execution)**. The case was adjusted: the value proposition for the moon switch was "window execution" and not the "night" tie.

> D21 Then it weakens: no window table can be extrapolated, and the submission of the bullet window and the status bar is replaced by "waiting for idle time to calculate" without any initial time commitment.

## D15 Running Over Window End = Locked idle plan to final (decided 2026-07-09)

**Conclusion: A mission starts and locks on the idle plan until it is final, and the service side cancels the entire mission by "task started in the window". ** Hard requirements for the service end: idle plan release cannot be "one-size-fits-all rejection outside the window" and must support "missions initiated within the window to the end" (grace period or task-level identifier) to write API The contract.

> D19 Supplement: The lock-in is the **provider attribution and release guarantee** (no refusal, no switch) and not the assurance of non-queuing - each request in the mission may still wait in line. **D26 Amendment (2026-07-14)**: Service-level activity hard-top 3h, not "lock to final". Cross 3h = renumber with task_id + resume (see D26).

Original analysis:

D3 The access threshold allows the mission to run past the end of the window. D11 It also stipulates that the idle plan is only available in the window, and that the two are colliding:

- A (recommended): Running is locking in idle plan until it is final, service-end write-off by "tasks started in the window" as a whole, and overwindows are controlled.
- B: The window closes immediately to the user-pays program continues - the user starts burning his/her own money when he/she falls asleep, and it is not acceptable, unless expressly agreed.
- C: Window stops at the end (go back to the hard border and overturn D3). Depends on whether the service idle plan refuses the request directly outside the window.

## D16 idle plan access mode = reuse of the Start plan mechanism (decided 2026-07-09)

Internally invisible provider, service-end window release (inclusive) D15 is the end-of-life grace. Client reverts to the Start plan building without adding a task-level temporary voucher to the distribution link.

## D17 Service-end status = all three new sets (confirmed 2026-07-09)

Window Table / Create Discretion + Write-off / idle plan release, which does not currently exist. Client press spec in API Draft contract mock to start work, take the contract to service end/product alignment.

> For amendments, see D18: three sets of resets to "configure distribution (window table + create caps)/ gateway queue access (replender protocol)/ idle plan release"The need for visible registration and final write-off is to be determined at the service end.

## D18 Queue to the service, with the client only trying and responding (decided 2026-07-09, amended) D6/D7/D17)

The real structure of the user clarification:

- ** Service-end load queue core**: global freetime task pool, cross-user FIFO(Create first) and the end of the service arranges for certain co-optation of access according to the resource gap.
- ** Client does not carry the queuing logic**, only three things:
  1. Create: submit by local limit of the number of tasks issued by service end (none) per-create (b) Acquisition interface; Multi-equipment same-account super-created hoods are naturally carried out by service lines).
  2. Window: Start an executive attempt on the earliest queued mission of the machine, requesting to call the service.
  3. Process queue header (inline/leave/position/retest interval): told to line keep queued (can show queued position) press Retry-After/(b) Refusal to try again; Let's go. Running.
- {\cHFFFFFF}{\cH00FFFF} {\cHFFFFFF}{\cH00FFFF} {\cHFFFFFF}{\cH00FFFF}{\cH00FF00} {\cHFFFFFF}{\cH00FFFF} The machine {\cHFFFFFF}{\cH00FFFF}{\cH00FFFF} has been retained but downgraded to implement the strategy {\cHFFFFFF}{\cH00FF00} D20 Overruled: the client does not issue simultaneously).
- Byproduct: PRD The queue of "N tasks ahead" is displayed and made real (optional) by the header position field.
- (Former "to-service" has been finalized: FIFO= Pre-registration D25; Final write-off = settle D22; Running Queue Midway D19.)

## D19 Every request in the mission can be re-teamed and the service should make every effort to give priority to running tasks (established 2026-07-09)

After mission access,** each model request may be re-queued by the service end**; The service is doing its best to get priority lined up to ensure the same job. Agent Loop Prioritize dispatch (new mission access gives way to a continuing request for a running mission). Client achieves caliber:

- Queue header processing condensed to **idle plan program adapter**Retry-After + Refusal to try again) and only feel "slow response this time" for ant runtime transparency -- loop. Reconcile existing `account-provider-business-error-retry` Mechanisms.
- Do not add a new status machine state: the task remains running; The Detailed Page Status Bar can temporarily display "Queue for Busy Resources (No. N)".
- Wait in line** not counted**"API "Failed by successive failures, waiting without ceilings (no one to watch the scene and wait for free); It's only true mistakes that end up dead.
- Aborts the waiting retry loop when the user cancels the task.
- Comment added (2026-07-10): One of the design objectives of the service-level priority queue - ** to ensure that requests from the same session run as continuously as possible** to avoid chronic hunger in the loop.

## D20 Combustion is controlled by the service, and the client does not do the machine serial (decided 2026-07-09, overturning D7)

Users can have multiple idle tasks and multiple simultaneous operations; ** The actual amount of the dispatch to each user will be issued in conjunction, as determined by the end of the service**. All queued tasks are initiated in queue order in the client window, with access to the gateway at the same level (combining) D18/D19 The header protocol.

- One-on-one dispatch still. single-flight(Assignment services are not subject to duplication of tasks) No local ceilings are issued between missions.
- The risk of multitasking with workspace and writing documents is fully consistent with multiple conversations with the user (the status quo allows) and no new worktree segregation is added.
- Comments confirm (2026-07-10): Future stratum by package (e.g. Max) Plan 3+System) — Service-end strategy, client unsure.

## D21 Client does not have a window concept: the commanding authority replaces the window table (the window form for D2 has been established for 2026-07-10)

Source: Flying Book Document comment area consensus. Client** does not judge peaks/low peaks, non-existent window tables**:

- Query service end dispatch authorization interfaces only when a non-final idle task exists; ** Interrogations are sent from the interface and do not die**.
- Response contains `canDispatch`(Current Sendable) + interval + maxTasksPerUser; canDispatch=true is the launch dispatch ("Submit" = this round of model requests can be released).
- Resilientness is at the service end: 24h free time, adding a small, well-calculated model - the client does not need to issue a copy.
- D3 Maintenance of the spirit of the threshold of access: from "time window" to "service-end authorization"; Running still has nothing to do with authorization. D15 Locked to terminal.
- UI does not make any start-up time commitments, and the text is unified "waiting for free time to count for execution".

## D22 Final write-off = visible settle reported + silent time-out bottom (decided 2026-07-13)

Former 7.6 To be determined. Add an interface, etc. `POST /api/off-peak/tasks/{id}/settle`(status + endedAt), client outbox mode: Final report, `settled_at` Marks the back, rolls the feeder, host starts the scan. Upon receipt by the service provider, remove the waiting list/active assembly, release amount; Silent time recovery is kept in the background. Write-offs of non-cost actions are recorded in the accounts on a purely resource basis. See you at the design detail. tech-design §7.7.

## D23 Host dialogue non-final whole-way lock +provider bound run field (decided 2026-07-13)

D5 only locked, completing the running / waiting_approval gap ("User direct program this session"):

- ** Non-final whole-way lock** coposer, manual intervention face condensed to state corresponding buttons: queued "cancelled / immediate execution", running "cancelled task", waiting \_approval "approved / refused to skip / canceled"The only path to direct dialogue is to cancel it first (automated termination, file retention, unlocked) -- "take over" = termination of automation.
- Alternative to veto: Untypists during running (hand message after task, cut user program). The semantic boundary of the session with the free/pay rotation cannot be explained to the user, and the benefit of flexibility cannot afford complexity.
- **provider bound to run domain**: idle plan selection key only follows the distribution injection and does not last to session configuration; End-of-life dialogue automatically drops the user 's own provider -- otherwise the first manual message after unlocking continues to burn the free pool, reverse breach D11. Inclusion MR3 Standards of acceptance and acceptance.

## D24 Long-waiting strategy: short-strangling x infinite detection, core-based Retry-After(decided 2026-07-13)

The end of the service may be down by the hour. Retry-After Client never sleeps long (2026-07-14 service confirmed that 429 will return `Retry-After`; The carrier is... HTTP 429/3105, non-defined answer head:

- **Rule 1 (first abandonment)**: queued first request Retry-After > `max(10 minute, current pollInterval)` Give up this dispatch and leave the mission behind in the second round of authorization, anticipated loop; Reassigns the resume semantic of interrupted recovery.
- **Rule 2 (single clamp x infinite detection)**: running state single waiting = `min(Retry-After, 5 minute)` Infinite detections (3h 36 times), the next detection capture is due to the early release of resources. Cursing with retry-after Parsing reuse `account-provider-business-error-retry` Existing logic; ** Budget exemption is a new switch** — new `offpeak_queued` I'm not sure what I'm talking about, but I'm not sure what I'm talking about.
- ** Rule 3**: UI factually displays retry tips and cancels/immediately executes readily available; Cancel abort waiting for the timer.
- ** Two service-end obligations**: hourly gap expressed in thick valves (schedulable = false + long-duration inquiry interval), do not add after hour Retry-After; The queuing response must be returned before the request is processed (zero model side effects). SSE Queue must not be turned in transit.
- Achieving a location: `apps/pixcode-cli/packages/adapters/src/model/{failure-inspection,failure-classifier,runner-retry}.ts` For more details tech-design §4.3.

## D25 Service-end compacts condensed into mission life cycle four interfaces (decided 2026-07-13, replaced) D21 Pol, final, 7.8-1)

> **History interface shape, has been D26 Replaced. ** Below `POST /register`,`GET /:taskId` 409 and `maxTasksPerUser` Use only to preserve the evolution process, not the current client contract.

** Denoted Rounded Model Request **:

1. `POST /register`\_ \_Other Organiser \_Other Organiser \_Other Organiser \_Other Organiser FIFO(** This is pre-registration, 7.8 to be determined**: FIFO Sequencing service endbooks, queuedAt Forgery/Multi-equipment elimination) and verified here maxTasksPerUser(Excessing limit 409).
2. `GET /:taskId`** Replaced D21 Global Poll**: Back `status + schedulable + queuePosition + nextPollAfter`. Schedulable = true window open + lined up. per-task).
3. `POST /messages`— = /chat tune model launched after schedulable. D19 Here's the fine valve: Running Guard, single request is restricted to evasive. D24 Short clamp x unlimited detection.
4. `POST /:taskId/settle`- Final Release/System(s)D22 It's part of the life cycle.

Associated: 1 global `GET /poll` / `off_peak_poll_state` A single-line watch is abandoned. schedulable/queue_position/next_poll_at It's coming down. `off_peak_tasks` Line Up (scheduler cross-process reading); 2 Submission from "local success" to "register failure" (409/net), UI needs failure--D18"None per-create "The interface" is then scrapped; ③ maxTasksPerUser Authority is in register 409, client-end local count is used only for button prognosis and multi-equipment excesses are blocked by the service; 4 Combined Control = service-end decision on how many tasks to double at once.

- Retention pending: whether the register merges with the first message(s) (currently takes "Queue to schedulable and reissues" with clearer responsibilities).

> **D26 Replacement (2026-07-14)**: alignment service end v2 actual contract - register `POST /ticket`(Return service Snowflake ticket_id), per-task GET Batch `POST /ticket/status`, Schedulable & Service Ready. For more details. D26.

## D26 Service-end v2 contract alignment (established 2026-07-14, amended) D3/D9/D15/D24/D25)

Contrast `pixcode-server` feat/off-peak It's... `off_peak_design.md`(v2). The service end is a system of access** with a strict time box** that differs from our assumption of running to the end.

**1. Double ID (task_id/ticket_id). ** Client submits its own `task_id`(a stable id for each idle task, meaningful within the user, not the only one that requires the global picture); Snowflake `ticket_id` Since then status/settle/messages ** Always with ticket_id**. Local watch plus `server_ticket_id` column, refilled successfully, renumbered and updated.

**2. Two-axis status machines. ** Service-end access status `queued→ready→active→expired/settled`; Client Execute Status `queued/running/awaiting_approval/final state`. Map: **Schedulable server ready**, **running server activity**, client terminal settle server settled, service provider triggers running or fails.

**3. Low-peak window is at the service end, and the client still has no window concept (D21 (c) Establishment.** `queued→ready` Promotion only in service-end low-peak window (default 00:00-08:00 + 12:00-14:00)Asia/Shanghai, support the midnight break; Non-low-end desirable/check ranking but not promotion. Clients do not exist/do not judge windows, only consult the state; The text "Waiting for free window" is authentic. Already ready/active The tickets are not affected by the end of the window. ** Amended D9**: queued ready missed window = the next low-peak window (not discarded) is set up; But ready 5min, active 3h is a hard timer.

**4. 3h cap + Auto-renumber renewal (Question 12 decided). ** Service provider active hardtop 3h, no slide extension, message receipt after expiry `400/3102` Amendment** D15/D3**: idle plan is 3h time box not "lock to end"The numbering is actually relaxed:** the same task_id allows multiple numbers** (the same task_id renumbers id after expiry). Clients do** Autorun**: active due/receivable 400/3102 Renumbered with task_id User perspective is one. running/Waiting for alternate, slowly running tasks; Each 3h segment is a ticket, tsk across multiple tickets.

**5. Interface/head alignment (replacement) D25 shape.**

- `POST /api/v1/off-peak/ticket {task_id}` → `{ticket_id, state, position, next_poll_after, …}`(picking, probably directly ready).
- `POST /api/v1/off-peak/ticket/status {ticket_ids:[…≤100]}` • Batch status (position / active_deadline).
- `POST /api/v1/off-peak/ticket/:ticket_id/settle`(only) JWT There's no body.
- `POST /api/v1/off-peak/anthropic/v1/messages` Boss. `Authorization: Bearer <jwt>` + `X-Coding-Plan-Api-Key: <original key>` + `X-Off-Peak-Ticket-ID: <ticket_id>`, body original Anthropic.
- idle plan provider = baseURL Point to this message peer, auth = JWT + coding-plan-key It's a provider; The service end holds the top key (free pool landing). Model ads `allowed_models` White list, body 10MB.

**6. Error-code map v3 (service-end 2026-07-16 document, amend 3001 for v2).** `3101/403` No valid coding plan to block submission; `3103/429` Numbering (+next_take_at, relaxed); `3105/429` Models and full belts** `Retry-After`** client press D24 `min(Retry-After,5min)` Refraining, eating 3h of the budget; `3103/429` Quantified band. `next_take_at`(absolute time, no.) Retry-After);`3102/400` ticket not available (expired/expired)settled/Non-existent/non-personal) ** Trigger rerun, misnotation **; `3006/400` Models are not verified by allow_models before submission of the white list; `3011/499` (a) The cancellation of expected results by the client; `2001/2002/2007/2010`(500) Reliance on an abnormal moment of retreat. ** The real signal of re-queuing/restriction is HTTP 429/3105 + Retry-After It's not an early idea. `X-OffPeak-Queue` Response**-D24 This is the basis for evasiveness, which is understood in §4.3/§ 7.6 by his formulation.

**7. Work to be performed by the client. ** Supply `X-Coding-Plan-Api-Key`(User coding plan program original key); Continuous batch rotation driver promotion (service-side uninhabited dispatcher, status check trigger); It's a good idea.

(Question 3 ready 5min start-up next_poll_after short: whatever.)

## D27 End confirmation (established 2026-07-14)

> ** Achieving status amendments**: model white lists, submission numbers and expired retrieving land that has landed; The user after the mission application below provider/He refused to jump. Off-Peak The private status machine was not adopted by the final code. See D44.

One-time confirmation of all remaining mouths:

- ** Refusal to skip keeping idle plan**: cut user provider only when "the user takes it on its own initiative/takes it over" (approval to execute sensitive operations / execute immediately / fill in prompt); Denying and skipping is rejecting + continuing unguarded, leaving idle plan (examining) D11).
- ** Model: optional + pre-submission allowed_models**. Oh, I need a server. `allowed_models` Exposure to client (new interface or config down) - ** Additional alignment to service end**. Collapse 3006 to the bottom.
- ** Submission call number**: confirmation of Queue `POST /ticket` It's not a low peak. It's not a low peak. FIFO, show position, just not promotion ready.
- **ready 5min invalid = automatic retrieving with task_id**: same as with active 3h due (uniform "any expired with task_id renumbering", question 3 does not rotate between the current period).
- **files_changed**: restore existing diff, MR4 Check, not separate.
- **Settle only settles the current ticket**: the expired old ticket service is natural and does not need settle.

### List of service providers/products aligned (knock them)

1. 429/3105 Replenishment `Retry-After`(verbal confirmation, v2 document to be completed).
2. ~ Exposure ~ `allowed_models` To client ~ Solved (2026-07-15): service end § 11.1 shared `GET /api/v1/client/configs` Grayscale Down `data.configs.offPeak.allowed_models` See. D31.
3. `take_number.limit` The actual value of the relaxation (with the multiple pick-up number confirmed as allowed for the task_id).

### Pre-construction code spike (fact-based, non-decision-making)

- `session/resume` Cross ticket continue + `updateRuntimeModelConfig` Cut midway provider.
- Could Client Read Original Plan API Key(`X-Coding-Plan-Api-Key` It's in front of you.
- `account-provider-business-error-retry` Load 429+Retry-After.

## D28 UI pattern = Automation Brother Entity, everything is based on the draft design (decided 2026-07-14, overturned) D5/D23 the dialogue model)

> **Amended calibre (2026-07-28)**: "Automations Tab" for this article Idle-time I've been working on it. D47 Shrink to Scheduled / Idle 2 tab, All Summary Delete; The remaining cases remain in place.

Figma(⚫️ PixCode - Zcode / Automation & Free-time Task Page) Finalized Parameter: Free-time tasks are ** Entities under Automations**, not "Delays on Dialogue".

- ** Created**: Automations Main View Whole Page Form()Task Title +Instracts + Item + Ask for application lower + model Idle-time time selected), Settings/History Two tabs -- fully reused feat/cron Creates a paradigm for a time job.
- ** List**: Automations Tab (All / Scheduled Tasks / Idle-time It's just that I'm not going to be able to do this, but I'm going to do it.
- **Entry** (4): Automations Main View button, New task Page Guide + Template card, 429/Coding Plan level exhausted in conversation toast guide, Create Via Chat.**PRD The moon switch doesn't exist anymore.**
- **Closed/rewritten**: D5 (delayed dispatch + queue lock), D23(non-final locking coposer, take-over semantics) Total invalidation - Run for new session, unlocked dialogue; Sidebar Moon Status Icon, per-conversation Submit confirmation windows, "Remember preference 30 days" disappears with the pattern. D26 3h continuation, four interface contracts, D24 Waiting for strategy, D27 The billing boundary** continues to be established** (acting on executive level run).
- Follow-up UI details are based on the Figma page as the only real source, spec §5 UI list is rewrited by design (this gliding is consolidated).

## D29 Cross-checking of drafts First set of drafts (grilling 2026-07-14)

> ** Realization of status amendment**: retention under authority; "Approval = Taking over = cut user key" and the exclusive waiting position are not accepted in the final code. See D44. Retain below is the feedback on the design at that time, not the current UI compact.

From the Figma "Automated & Busy Tasks" page, a question-by-issue board:

1. ** One-time entity**: creation of the pick-up queuing and running to the end; Do not do Run again (server settled tickets are not identical to task_id fetch, run again = new task_id, go from template/copy entry).
2. **History = one line aggregates the entire implementation**: 3h run-off is transparent to users and does not follow paragraph-by-paragraph; Go to session jump the only session.
3. **Pause/Continue(Programme A + Manual Continue)**: Pause = client stopped dispatching and the ticketing service line continued; Suspended in the middle to ready 5min which does not receive the vote ** stopped in Paused state and does not automatically retake**; Continue: The ticket is alive = the return to distribution (zero cost), the ticket is cancelled = the manual renumbering is back in line at this time. The amount of consumption is always triggered by a visible action by the user. • To fine-tune the design: Tooltip "will be put back in line" should read "must continue manually in order to renumber".
4. ** Permission default = Ask for application** (security priority), form on site alerts: "No one to perform during idle hours, and the operation to be confirmed will be suspended until you respond."Open to all four. Ask/Edit automatically/Plan/Full Access, map the existing PixCodeTaskMode. Derived: Approval = Takeover = Cut user key until it is finished (D27, the vote is no longer required; Refusal to skip the idle plan, renumbering the tickets when they expire on the "No" action.
5. Directly adopted by design (uncontroversial): Up to the maximum create ash + tooltip "Free tier limit scheduled"; Non-coding plan user buttons with locks + "coding plan users only"; Multitask simultaneous queues (doka bands); Model lower =allowed_models white list form.

## D30 Cross-design determination + Paradigms Revision (grilling 2026-07-14)

1. **Est. Expected to be cut**: cards show only bits (#N in Queue) and clients do not make any time estimates (#N in Queue)D14 (a) Portfolio implementation; The service side does not need to add an estimate field. • Design redrafts.
2. ** Final calibration **: 24h rolling, distinkt task_id service-end configuration (** containing Paused**, not returned); Same tab_id multiple-numbered non-repeat count (resumed running/Continue/Resume all credits after rejection. "X free runs every 24 hours"• Service alignment is determined.
3. ** Stay awake = single global switch**, list banners/create pages/set General three entrance mirrors, unified text; Achieved = `keepAwakeWhileRunning` Configure + powerSaveBlocker Effective during active missions (D4 landing pattern).
4. ** The entry is condensed into two **: Automations Main View button + New desk guide & template card (platform = pre-fill created form). ** Cut off**: 429/Coding Plan level exhausted toast guide (the frame v1 is disabled), Create via chat access when idle.
5. ** Sidebar**: Group View System Group Idle-time "tsk" (cross-project aggregation, count badges); Project view does not appear;**D12 per-workspace Cancellation**. Entry click: no session (queuing/suspensing) task details page; There is a session poignant jump session dialogue (maintain the top to "see the task" return details).
6. ** terminal card**: retention of display (Succeeded/Failed badge + time), but Dellete, not self-cleaning. Sorting calibration modified to press only `createdAt` Inverted, no longer in active/final groups.
7. ** Edit window period**: queued/paused The whole field can be edited (the ticket only locks the queue identity and is read when the prompt dispatches); Running locking editor (can only be cancelled); Final reading only. Dropping the draft bullet window follows the scheduled pattern.
8. **D25 (a) round-and-off revision (model combination)**: no longer "pre-build host dialogue at the time of submission" — creation of table + pick-up numbers only; \*\* On dispatch createTask This post is part of our special coverage Global Voices 2011. sessionId First run back to fill, interrupted recovery is still the same session.
9. **D23 Revision (Practical Link)**: coposer lock invalid --run session is normal conversation, running user plug-in z.code Status (business queue message); But ** Queue messages have to go to the user's own program**... D23 The "provider binding run domain" is more critical than before (the free-of-charge pool for stop and end-of-life chat). MR3 Accept + spike overwrite.
10. ** Status machine added paused state** (user initiative): queued paused()Pause/Continue); Paused's vote expired and stopped in Paused (%1)D29-3); Used to cancel, edit.

### The feedback list for the design.

1. Get rid of the card. Est., save only a second.
2. House tooltip textual change: "A suspended ticket that has not begun will expire and will have to be "continue" in order to wait manually (the current case implies automatic release, in conflict with the manual Continue semantic).
3. Permissions are defaulted to remain assk for approximation, but the form needs to be followed by a cautionary line: "No one is allowed to perform during idle hours, and the operation for which confirmation is required will be suspended until you respond."
4. Missing state supplement design: Running State card badge, terminal card style (Succeeded/Failed I'm sorry to bother you, but I'm sorry. Paused-An indication that the vote has lapsed (to continue manually).
5. System Notification Style not painted (completed/failed/ etc. confirmed three, interactive press D10: macOS best-effort button, click jump session.
6. "One free run every 24 hours" has been replaced by "one free run every 24 hours" with the number of service-level configurations.
7. The light-flow entrance frame of the dialogue (429% toast-guided)v1 is disabled.

## D31 Client greyscale switch access (set 2026-07-15, alignment service §11.1)

§ 11.1: Off Peak client portal distributed through ** existing common configuration interface** greyscale -`GET /api/v1/client/configs`(Authorization optional, Common Params walk the existing unified Header), client from `data.configs.offPeak` Read,** zero new requests**. z.code The interface consumer already exists. `forceUpdateGuard.ts` We're going to start a tougher check. `account-providerCodingPlanSubscriptionProvider.ts`........................................................................................................

Fields: `enable_offpeak_task`(Function total switch, false/Missing/unfailed greyscale does not release key by pressing off) + `allowed_models`(List of greyscale user-optional models). Service-end clarity: this configuration** only controls exposure and model display** and does not replace service memory/low-peak/ticket access/white-list verification (3006 binges unchanged)D27 (c) Establishment.

Client decision three:

1. ** Greyscale uncut = completely hidden, locked within greyscale**: Idle-time Tab / Create button / Template card / Sidebar grouping all unrendered; "Non-coding plan ash lock"D29-5) is effective only when the greyscale is hit. Two layers of exposure: greyscale, then reading plan.
2. ** Valid opening of judgement = `enable_offpeak_task === true` and `allowed_models` Non-empt**: Model list empty/missing is considered incomplete, closed (hidden) and does not display an unsubmitted form.
3. ** Mid-turn of greyscale: stock continues to run, with only the creation portal**: configuration is updated and available to false - creation entry (button/template card) hidden; If there is a non-final inventory task, it is not possible to do so. Idle-time tab/The sidebar group still displays the inventory and runs to the end (service-end ticket access is genuine authority); No stock is hidden as a whole. The model was removed from the white list without prejudging its inventory, and it hit it when it was sent. `400/3006` Go on now and fail.

By-product: D27 (a) Closure of item 2 of the alignment list (exposure allowed_models); Spike Add - Confirm Existing client/configs ♪ Take the time ♪forceUpdateGuard To start a one-time event) the greyscale refreshing rhythm may require a drag when the entrance is opened.

## D32 Cut off v1 (decided 2026-07-15)

> Delete landed "immediately"; The approval to cut provider at the end of this section is only the remaining intent to condense at that time and is currently not operated.

D30 Decided card menu (queued=)Pause/Delete/Edit) and Figma do not have an "immediate" entry, but §0 billing boundary table, D18 Small left items, RPC The list still leaves the entry, and the documents are contradictory. Confirm with the user:** Figma/D30 The card menu is in line, v1 does not do immediate execution**. You want to run now = start your own conversation after you cancel the mission. Associated clean-up: billing boundary sheet line, RPC `offPeakRunNow`, the migration table "queued out of line" line, spec §3 took over the "immediate execution" from the trigger list. Cuts the trigger of the user program are two: permission to perform sensitive operations, and the active fill of prompt in the run session.

## D33 Run field landing = per-turn runtimeModel Injection (set 2026-07-15, landed) D23/D30-9)

spike ②(tech-design § 11) Confirms that setting the model on the session will last three layers (app cache) `runtimeModelConfigBySessionKey` / CLI `record.modelRuntime` / WorkspaceCatalog) D23/D30-9. The two scenarios were compared and finalized with users ** (a) per-turn Injection**:

- Every time I send it. sendPrompt carry alone idle plan runtimeModel, effective only for that round; Do not write session resident model, do not drop three layers cache, don't touch workspace datalog()`applyWorkspace:false` Semantics.
- The session model has always been the user's own post-final chat ** Natural ** walk-in provider, no back-to-time problem.
- CLI The operating state must treat the "session resident model" and the "active turn temporary model" as two layers: `ensureModelReady` An active turn temporary target can be verified, but it should not automatically be returned to the user model because it is not in workspace datalog; This exception is only authorized by the active turn tag in the memory and does not ease the catalog boundary of the generic hidden model.
- Provider registry may be hotly updated during the turn run. Every time. overlay/registry Rebuild must use 'Most Recent Workspace Catalog '+active turn runtimeModel The user model will be restored after the turn and the temporary provider will be cleared by the latest workspace datalog.
- Application, thermal renewal, restoration and clean-up must enter the same session model configuration serialized boundary; Recovery and cleanup before ready/queue drain. The restoration of the original model should still remove temporary proofs and go to the bottom of the available model for workspace datalog, leaving no "runtime" point to the half-state of the temporary provider that has been deleted.

```text
workspace catalog ───────────────┐
                                 ├─ latest catalog + active turn override ── model registry
sendText(turnRuntimeModel) ──────┘                              │
                                                               ├─ provider registry refresh: reserved override
turn finally: restore user model ── clear active override ─────┴─ rebuild latest workspace-only registry
                                                               └─ release ready / drain queue
```

- Option (b) for rejection: createSession Sets an idle plan + terminal event retanglement + pre-drain interception — small changes but competition exists for retracting with lined drain.
- Cost (project acceptance): angent service/CLI The side needs one that doesn't fall. per-turn runtimeModel Channels (existing) `PixCodeAgentSendPromptParams.runtimeModel` V4 not answered sendText Main path, and write caches after send, need to be expanded.
- Auxiliary project decision (same date): service end mock delivered to ** mark + environment switch** (real) HTTP clit is contractually achieved, concerns are raised, mock is really a lively process, and the connection only deletes the switch); E2E This round will be done together. catalog/matrix Cut and confirm with the user first.

## D34 Completing thought depth fields (decided 2026-07-16)

Field model was drafted missing: the configuration face of the field is model + projecter + Mode + thoughtLevel, off-peak Model + was only moved while drafting permissionMode(=mode),`thoughtLevel` Not moved - D1 -D33 There has never been a discussion of whether to give free time a deep mind to the task, and neither has it decided nor decided to cut it. Figma Create Form Composer `Max ▾` The thought depth selection (consistent with automation) proves that it should have.

** Conclusion: completion `thoughtLevel`, align with automation. ** provider still stays (idle plan for free time). D26/D33). Cross: Shared type/ Create reference + `off_peak_tasks.thought_level` Column + OffPeakRun Protocol + host distribution `setConfigOption("thought_level")` I'm not sure what I'm talking about. per-turn Provider Inverted Unchanged) + UI Composer tool bar thought depth down. Save workspace default (no fill-in or no distribution).

## Left-over items (successed with approval)

- ~ queued state operation = cancelled/ immediately executed ~ (has been D30 Card menu + D32 Replaced: queued=Pause/Delete/Edit, no immediate execution; Failed does not automatically retry, but can be re-listed manually (reconciliation).
- The details page "Depletion/residual" field is automatically cut off with no balance/disappearance.
- "Remember the preference for 30 days" only one field in permission mode.
- Code Field Naming Uniform `offPeak`(Table) `off_peak_tasks` The name of the branch shall remain unchanged.
- All files relating to the balance, such as the "go to the full value" jump, are disabled.

## D35 Marginal Figma Frame-by-Fixing Conclusions (decided 2026-07-16)

Use it. agent-browser The example of isolation constricts the entire idle frame of the Figma "Automation & Busy Tasks" page:

1. ** Accomplished (Figma has, spec has been listed or is not in conflict)**: Discarding draft bullet windows (4889-1942, spec § 5 would have required "scheduled" - but scheduled has not been achieved by itself and has been idle); History Tab Tables Instructions/Triggered/Status/Duration + Line Menu, 4866-2819) yet.‖(4866-3106); Downline two row styles + selected (4835-4974, return master) `mode.description.glm.*` (a) The case; Full access to the top right tip (4970-2055) was not opened.
2. ** Ceiling ash = reaction (transitional state, already D38 Replaced)**: current client without quota query API(No such endpoint exists for the four interface contracts), "Free tier limit arrived" ash can only be removed after 3103 is received in the creation and next successfully created. mock gateway patch `PIXCODE_OFFPEAK_MOCK_QUOTA_COUNT` Injecting for acceptance. ** Follow-up plan**: the new quota query interface is replaced by an active check of the quota before the entrance opens/creates buttons are rendered and will no longer rely on the 3103 failure to react to ash. Currently, it is being achieved only as a front-end option before the quota-free interface.
3. ** Non-coding plan lock-in = client is determined according to the current-time registration form (2026-07-16 user board overturning this article's initial "suspension"; Qualification True has been D40 Replaced) **: At that time agreed to vary service level fields - when no valid subscription `codingPlanProviderAvailability` Add plan program set `systemDisabledReason` and sync renderer registration form, UI sentence `hasActiveCodingPlanProvider`(zai/account-provider coding plan + account-provider (a) Team-system connectivity; Start plan does not count. (a) The lock has priority over reaching the upper limit of ash; The registration form is loaded without flash locks. mock Show Walking `codingPlanActive` Force Channels (Full Channels)`PIXCODE_OFFPEAK_MOCK_NO_PLAN=1` Displays the lock state), the true path does not send the field down. D40 Further proof that extensive scanning of the registration form will split the log with the runtime credit card. The status quo is changed to host resolves the current sensitisation back-to-UI sensitisation support.
4. ** Retain invalid** Autogroup: "over queuing" + automatically put back in line (4866-2175 part, overturned by D §266 decision-making); Light-flow entry frames for dialogue (4828-1642), D30-4 v1 abolished; All tab idle Est.(D30-1).

## D36 Up to the maximum ash = configuration + local record prefix (2026-07-16 user panel, already D39 Replaced)

Service-end contract truth: internal warehouse `pixcode/pixcode-server` It's... `docs/off_peak_design.md`(§11.1).

** Target **: Not against the wall - Create an early ash button by "Access to the range from the service end + Local Rolling Window Number Record".

** Field name confirmed (2026-07-17) D36 )**: service provider `data.configs.offPeak` Now three layers. `enable_offpeak_task` / `allowed_models` / `limit: { max_tasks, sliding_window }`(Examples) `{"max_tasks": 5, "sliding_window": 86400}`).`sliding_window` The unit is** seconds** (unnatural days); `max_tasks` is the maximum number of requests successfully submitted in a scroll window. Client Read and Service `off_peak.take_number.{limit,window}` Consistency - Fields Missing/Irregular/Unattracted Greyscale Zoom is considered not to be submitted for new task (by pressing) D36 The same goes for the 3103 before blocking.

** Numeric caliber (authority amendment) D30-2**: by user in the scroll window `off_peak_tickets.created_at` Counts, counted once and every time a ticket is created successfully; ** Only after the latest ticket has not expired** — with task_id tickets still alive/Continue waiver** Continue/Retrieving will create a new ticket and account for it**D30-2 Keep running. Continue/Retrieving all credits after rejection is too broad, as the service document tightens. Settle / ready expired / active ** not returned ** occupied; ticket automatically restores spaces after moving out of the scrolling window when creating.

** Precedence of local count**: continuation of run/expired recovery of consumption at service end but not necessarily new to the client `off_peak_tasks` All right; More equipment is even less visible. • Local counts are prejudged \*\* (a reduction in the number of invalid hits by early ash) and service end 3103 remains the bottom of authority. A path to be achieved: `resolveOffPeakClientConfig` Parsing `limit` Repo add a scroll window ticket-take Counting `count >= max_tasks` Pre-ash creation button, 3103 left in pocket.

## D37 Differences Figma (established 2026-07-20)

12 Figma drawing boards and 49 left and right maps diff are the UI truth, while retaining the words of the already established schedule attendees:

1. ** Named Layer**: English UI =`Idle-time task`, Chinese UI = free-time task; Technology fields are used separately `OffPeak*` / `offPeak*` / `OFF_PEAK_*` / `off-peak` / `off_peak_*`.
2. ** Local Project Boundaries**: New column for the entire Automations current window opened and available locally, unlisted recent/remote; Created items are not subject to modification. Inventory remote missions continue to be visible and managed.
3. ** End border**: mobile phone `/remote` Full hiding of Automations; Desktop Remote Workspace Hide Idle-time.
4. ** Card Navigator**: card owner clicks fixed access Settings/History; Go to session is a visible secondary operation.
5. **History is still one execution**: each task has only 0/1 rows and no new runs tables are added. `startedAt` Show later, harmonization in progress `In progress` Final Map Succeeded/Failure/Skipped. Delete history only. `historyDeletedAt` Hides the line, does not delete the task, session or execution field, and does not confirm with Undo.
6. ** Point to boundary**: non-Full access first submitted a warning but created immediately; No subscription template clicks to show 8 seconds with Upglade and close X to Toast; The lock button continues to show the Tooltip.
7. **keep-awake Quotas (Quotas part has been D39 Replaced by:**keep-awake It is still a permanent set-up across the board and creates no changes; At that time, it was agreed that the local configuration count would be only UI prejudged, and the service 3103 would retain final authority.
8. ** Receivable**: 1440 x 960, Dark, en-US, fixed sidebar and certainty fixture as the main baseline; light/zh-CN Do semantic acceptance. Multi-Popover combinations of Figma are broken to stand-alone accessible status; Do not introduce screenshots matger, use left and right HTML Article-by-article tag resolved or available ADR Based on anticipated variances.

## D38 Expiration pre-ash, 3103 only as a single creation error (2026-07-21, already D39 Replaced)

There are no read-only detection interfaces at the service level. `client/configs.limit` Only a static cap and scroll window is created, which does not cover the true use of the service end, such as multiple device pick-up numbers, expired retrievals, etc. Current `429/3103` And don't go back to what you can rely on. `next_take_at`. And so... D35 Reaction style `quotaExhausted` and D36 The local scroll count does not give a reliable recovery time.

** Final interaction: no earlier ash.** Coding Plan (b) The qualification lock remains; The amount no longer participates in the determination of disabled to create buttons, empty entrances or template cards. Could not close temporary folder:%s `POST /ticket`: Successfully creates the task, receiving 3103 shows the error of "Free tier limit reached / free time available" and restores the point of entry immediately after this request. Clients do not last or keep in memory exhausted Boolean, not local `limit` (b) Counting of requests to prevent them; The service end 3103 has always been the sole authority for volume access.

```text
Create a portal (Coding Plan eligibility gate only)
  -> POST /ticket
     -> success: create task
     -> 429/3103: Display error; do not drop the task; allow another click after the request is completed
```

## D39 Service-level availability snapshot + exact recovery time (established 2026-07-21)

Service `main` Yes. `7d90055719ee6e6be3424a90441967e359618d4a` The volume search contract was updated and achieved:

```http
GET /api/v1/off-peak/ticket/availability
Authorization: Bearer <pixcode-jwt>
X-Coding-Plan-Api-Key: <coding-plan-api-key>

→ { code: 0, data: { can_take_number: true } }
→ { code: 0, data: { can_take_number: false, next_take_at: 1783908000000 } }
```

`next_take_at` is the Unix millisecond time stamp, which returns only if a new ticket cannot be created at this time. ♪ It's rolling in the window now ♪ `limit` Threshold for ticket `created_at + window` Calculates, so dynamically lowers the service 's limit still gives the correct recovery time. The result is a snapshot of the call; If the query is successful, there may be co-payment of the requested consumption amount, which will eventually remain at `POST /ticket` Yes.

** Client responsibilities reclassified:**

1. `GET /api/v1/client/configs` It's... `offPeak` Keep Only `enable_offpeak_task` and `allowed_models`, remove non-used `limit` Fields, Parsing and Local `createdAt` Count.
2. When entering the Automations, you can ask yourself about avilability. `can_take_number=false` Create button early ash, tooltip display service `next_take_at`; Query again after point, not lasting `quotaExhausted` boolean.
3. Press when aailability query failed D43 fail-closed; The real creation is still from `POST /ticket` Dealing with queries after success and competing.
4. There is a parallel window between the avilbility and the true after the actual pickup number. If `POST /ticket` Still returns 3103, UI displays this error and refreshs the aviality immediately; Service 3103 is final access authority.
5. 3103 new response from `data.next_take_at` Carrying recovery time; Client compatible top level of old mock `next_take_at`, but do not convert any one error to an open-ended boolean.

```text
client/configs ──> function exposure + allowed models
                         │
                         v
ticket/availability ──> Create button quota snapshot + next_take_at regular refresh
                         │ can_take_number=true
                         v
POST /ticket ──────────> Final admission (concurrent race conditions are still possible 429/3103)
```

## D40 Coding Plan Qualifications are harmonized with supporting profiles (established 2026-07-22)

D35 It's a broad. provider-registry The scan answers only "Is there a available package in the cache?" It does not answer "what is actually selected by the current projectr family."Old runtime searcher fixed-to-read a person account process key, resulting in UI releaseable PixCode/Team, the numbering or automatic turn still reported `codingPlanApiKey` (a) Missing; It's still possible to switch to JWT, ticket key and turn key into hybrid certificates at different points of time.

**Conclusion: eligibility, documentation API and per-turn Runtime shared a host snapshot on the side.**

```text
provider family + family mode + selected connection key
                         |
                         v
       exact connection classifier (Start/API Key rejected)
                         |
                         v
 selected provider registry entry / existing Team runtime-key projection
                         |
                         v
 OffPeakCredentialSnapshot { support metadata, JWT, codingPlanApiKey }
           |                         |                         |
           v                         v                         v
 sanitized UI support      availability/take/status/settle   per-turn model
```

Support matrix fixed to: PixCode Coding Plan Original Key, account processer individual Plan Original key, account program Team project runtime key (reused) `${apiKey}.${secretKey}` helper). Start Plan, API Key Mode, unselected, active OAuth projecter does not match the selected family, disabled, shale or parsed selection/Access to change of identity is denied; Bans scanning for arbitrary caches provider or backscrambling of individuals after Team resolves failed. UI Receive only provider family/id/selected Key waits for dissensitisation metadata, no contact with secrets.

Service `main@ec2b18daa01b8e1b801f0691ac22153c2e56c6db` , press the verifier JWT Login program support account-plan♪ And put `X-Coding-Plan-Api-Key` When opaque credential validates the composition of the package, three key forms can be shared with the current five-end contract; Start Plan JWT No, Coding. Plan API Key, not included in the support matrix.

## D41 Homepage Template Navigator to Any Coding Plan Release (established) 2026-07-22)

The home page template clicks only to carry a draft into the creation form and does not take a number or start runtime. ♪ And if ♪ D40 It's... selected-connection Doors are forbidden to get here early, provider is not selected, but account number is available Plan Could not close temporary folder:%s Product calibration: The homepage navigator only determines whether any of the provider snapshots are not banned. PixCode Personally, individually or individually Plan; Start Plan Not included. The user manually closes the program is not the same as canceling the subscription, but still counts as " an existing package."

```text
New task template click
        |
        +-- No Coding Plan --> Upgrade Toast + No drafting/no navigation
        |
        `-- There is any Coding Plan --> Write a draft + Enter the creation form
                                      |
                                      `-- Submit and still go D40 selected connection access control
```

D41 Loose navigation only, do not select or switch provider, and do not allow runtime to scan caches and select vouchers. Create buttons for Automations, Create Form Submission, ticket API and per-turn Runtime Continue D40; No Selection family/connection Time sheet submission is disabled.

## D42 Team Plan Client transfer established, test backend still blocked (identified 2026-07-22)

Windows package for tester `3.5.3-alpha.0@fc76b00d` Switch to full account program Team org/project After, Team Project API Key Preheat Return `status=existing`, entity parsing to the same org/project It's... `scope=team` and Off-Peak Availability entered service Plan middleware. Test backend to confirm further that verifier calls subscription when relying on `3101 coding plan is required`, then packaged as the current infrastructure contract `HTTP 500/code 2007`. This excludes the "client without key" - key is missing and should return directly to Middleware `403/3101`.

In the same round `POST /ticket HTTP 429` Body_size=0 in service provider access log, independent global HTTP No, no, no, no, no. `next_take_at` It's... `3103` Take a number. Decision-making

- No return of account programmer key and no disguise of the Team package as a successful customer fix; The backend must be filled with Team credential verifier branch or leave existing subscription dependent on acceptance of Team project runtime key.
- The client is clear. `code=3103` This post is part of our special coverage Syria Protests 2011. `2007` With nudity `429` Display is not available for the time being.
- ticket client to supplement standard source/request-id Header, and use service `warn` Path, HTTP/code I don't know what you're talking about. Ban Record JWT, API Key, secret or fingerprint.

## D43 Create access to read fail-closed(Done 2026-07-23, replace D39 It's... fail-open)

Users explicitly require that "incompetence and temporary dependency anomalies be prohibited". Create access no longer as a lossable amount to optimize, but rather as a service-end access confirmation: only selected-connection Support successful and latest `GET /ticket/availability` Successfully returned `can_take_number=true` \_Other Organiser

```text
selected connection support
        |
        +-- unsupported / unresolved -----------------------> Forbidden
        |
        `-- supported --> GET /ticket/availability
                              |
                              +-- true --------------------> Allow creation
                              +-- false + next_take_at ----> Forbidden to enter, recheck at the point
                              `-- loading / network / 5xx -> Forbidden to enter, refresh and try again
```

Temporary dependence does not constitute a permanent qualification conclusion, but remains prohibited until the next successful refreshment. Manually refresh, re-enter or `next_take_at` The temporary door ban may be lifted by re-checking at any point. `POST /ticket` It is still the ultimate authority of avilbility after its success, and it is used to keep pace with the level of competition between queries and submissions. Create a request for self-failed return to inhibition until avilability succeeds again. New Task Possible short overlap with Automations during navigation, initialization of which must be in shared store single-flight, proscribes the simultaneous distribution of late-to-flow/successful-covering requests.

## D44 Permission, take the ordinary session, cut it off. Off-Peak Dedicated waiting status (decided 2026-07-23)

The code fact is... per-turn `runtimeModel` Overwrites the entire autoturn. permission/elicitation Executes the blocking tool within the ordinary session and waits for the user to respond, but does not end the current turn; So just subscribe to events and write `awaiting_approval` I can't do it. D11 The cost switch will allow the Review card and the special notice to promise a non-existent provider handoff.

** Concludes that the product is calibrated with the current operational boundary and that no intermediates are added.**

```text
off-peak sendPrompt(turnRuntimeModel=idle plan)
        |
        +-- permission / elicitation requested
        |       |
        | +-- Normal session displays and collects responses
        | `-- off_peak_tasks.status keep running
        |
        +-- approve / deny --> continue the same automatic turn, still using idle plan
        |
        `-- turn terminal --> restore user resident model --> drain user queued messages
```

- Delete `awaiting_approval` Field state, Repo writing mouth, card review display and Off-Peak Dedicated confirmation notice.
- If the historical database exists, move at initialization to `running`; Starting recovery is still handled by runningqueued.
- Ask for application permission options are maintained, security confirmation is still done by regular session.
- completed/failed Still by Off-Peak Notification of convergence; permission/elicitation The notification is the responsibility of the session general link only.
- If future products are re-requested to "provider after approval" they must be designed to be validated mid-turn runtime-model Handoff, re-introduce the polymer state, not just recover. UI/Repo Shell.

## D45 Auto turn on free time to prevent the creation of a timed task (scheduled 2026-07-23)

The first run and the continuation of the free-time task will enter the ordinary session, but the executing body will be the backstage automatically turn. Models can be called if you follow the full tool interface of common user turn `CronCreate` Creates a new, durable schedule definition that allows a free time to be used to spread out to subsequent timed tasks without a user ' s clear operation.

**Conclusion: sent at each free time sendPrompt \_Other Organiser `CronCreate`.**

```text
First run createTask ──┐
                  ├─ sendPrompt(toolDenylist=[CronCreate], turnRuntimeModel=idle plan)
ResumeTask ──┘
                              |
                              +-- CronCreate: This turn is not exposed
                              `--CronList/CronDelete: keep available
```

- Denylist only sends this message without writing a permanent configuration of the session; After the autoturn ends, the plain user turn tool surface is still determined by the session 's own strategy.
- \_Other Organiser `automationId` Mark. The idle task and the cron are fraternal entities, and falsifying the mark would contaminate the cron session attribution, task aggregation and historical semantics.
- First run and then continue run `sendPrompt` The front path is different, but must be condensed to the same free time turn denylist to avoid re-exposure. `CronCreate`.

## D46 House cancels two confirmations and updates of alerts (decided 2026-07-28, replaces D29-3/D30-2 UI caliber)

The user specifically requests House not to play a second confirmation and executes the menu entry as soon as it is selected; House at the end of the line message icon and Tooltip continue to be kept and use the product to specify the file:

- English: `Tasks paused beyond the queue wait time will be placed back in the queue`
- Chinese: `Tasks that are suspended for longer than the queue waiting time will be put back into the queue.`

This time only changes UI interactive and presentation files without changing the existing paper status machine; Tooltip is a user-oriented simplified description:

```text
queued -- Pause (no confirmation pop-up window) --> paused
                                  |
                                  +-- ticket has not expired -- Continue --> Resume distribution
                                  `-- ticket expired -- Continue --> Requeue
```

And so... D29-3 The fact of operation in the middle of which "no automatic retrieval after suspension, restoration or re-allocation on the validity of the instrument at the time of Continue" continues to be established; D29-3/D30-2 This decision was replaced by a request to Pause to confirm that the bullet window and the UI part of the old Tooltip file were replaced by this decision.

## D47 Remove All Blend Tab, keep only Scheduled / Idle two tabs (declined 2026-07-28, narrow) D28 3 tab caliber)

Product determination: Automations remove "All / All" overview tab, defaulted on Scheduled questions; Idle-time task still press D31 Greyscale control. Discontinuation/adaptation derivatives:

- All proprietary two types of tasks share a mixer (two rows / 132px rows high / 16px space, idle lined up, hidden) `Task created` (b) Delete the entire section title and no longer provide a cross-type overview; Two types of cards only maintain the synonym of a separate list in their tab.
- Selected Idle Tab when greyscale closes back to Scheduled (formerly All); When idle, only Scheduled monotab, action row still carries refreshing and creating entrances without hiding the whole line.
- keep-awake The hint bar is a global switch (the Mirror Settings page, "General") and it's not the same. powerSaveBlocker Do not bind idle time active count) The timed task running session also benefits: replace with Scheduled / Idle, both tabs show - the list is in front of the taskcard, the blank card is in front, the banner is behind, and no longer bind idle visibility.
- `offPeak.tabs.all` file keys are deleted.

Corresponding realization: `AutomationsTab` Concentrate as `"scheduled" | "idle"`,`resolveVisibleAutomationTabs` and `resolveAutomationTabAfterOffPeakChange` Based on the above calibre; populated-list Fieldity and tab contract test for decision-making (and spec.md Synchronised entry) is the basis for the assertion.

## D48 Group As When Sidebar is Free tasks-index First-class line (decided 2026-07-28, replacing virtual id folding/renderer sorting mechanism for the same day)

Background: Idle-time The sidebar group was previously a stand-alone component, using only Scheduled TASK*GROUP*:: Visual category. Two user feedbacks (not to drag, not to cover all of them) exposed the continuing cost of "visional consistency, behavioral twin tracks"; 2026-07-28 Virtual grouping in the morning id + localStorage Sort of completed the two behaviors, and then completely closed down through the grilling session. Core mechanism = cross: `offPeakTaskId` Betsk meta persistent markup (not used) cronAutomationId, D45 This is the first time that the country's borders have remained the same. `ensureOffPeakGroupMembership` Write the real system grouping, UI go grouped primary tube lines.

Key trade-offs for the determination (for a complete contract, see spec §5.1):

1. ** Mirage Protection Line is visible** (rejection of 3-5 person-days program for strict copying of cron, queue for Automations): `sessionId` Write tasks-index Okay, no session--D30-8 (a) Continue to be established; Sending `session/create` Carry the same id seamlessly upgraded, lined up. The protocol already supports the creation of ids (pixcodeSessionCreateParamsSchema.sessionId optional).
2. **Degraded domain**: accepted grouped view open-workspaces-only scope, cross-project aggregation entrance condensed to Automations main view; No exceptions are made for individual grouping.
3. ** Member relations are loose**: can be towed/towed without closed guards; Mark and line don't follow group.
4. ** Unified archive**: line closing = archive, with phantom lines ("quiet" synonym: mission running, running through the archive list), no confirmed bullet windows; Deletes/cancells the Automations Card menu. The original sidebar "Return and delete" after confirmation.
5. ** Sorting within group, permanent copy of empty group **; Group header "+" is the only non-copying point (the drafting synonym for entering Automations, cron is wrong when idle).
6. ** Total inhibition**: Mirage lines are visible when there is only a sidebar. Project/Timeline/Pinned/Search/web remote control is non-existent; Click on the Mirage Line Automations.
7. ** Decommissioned and relocated**: virtual id mechanism, `pixcode-off-peak-sidebar-order`, projection to remove the whole; Local folding/sorting preferences accept resets (not issued with the official version); Stock migration, etc. (with session return tag + member, no session completion mirage); `OFF_PEAK_DEFAULT_GROUP_ID` Go to Shared and CRON_DEFAULT_GROUP_ID A parallel (the old border premise of "no-go-shared" disappears with the real membership).
8. ** No temporary functional switches**; Three MR landings (twig atom switching + migration end of test), sec first.

** Revised in the evening of the same day. D48-A**: After the audit, the first option was re-checked "cron strictly" — no sidebar, no illusion, main view is the only queue management area before the queuing/suspension of assignments. The basis for the revision (unknown evidence at the time of grill): 1 inhibit single point chokepoint —`fetchTaskListMembershipSets` It's... taskIndexItems Feeded and smoothed lists at the same time, full inhibition needs to be spread over renderer list construction, service-end listTasks, search, etc. at 5+, the "triple-variant" permanent tax is concretized; ② `sessionId` Prefilled breach of the "Existing = Runaway" implied contract Go-to-session (b) Multiple dependencies on door control, OffPeakTaskList card entrances, etc.; 3 Proceeds revaluation - Mirage purchases only one jump Automations sidebar bookmark, and only Automations are assigned to place/suspensed/deleted. A phantom line is a pure incremental upgrade path, and the phantom line is visible in spec § 5.1 at "suspend," trigger = real user feedback requires queued task sidebars. Article 4 Uniform Archive was then simplified to "Send release closure = archive" (in the synonym of no shadow line archive); Article 6 Total inhibition of use (insolvable object); The remaining articles remain unchanged.

**MR revision D48-B 2026-07-28)**: Clarify the range of mission support (v1 desktop local exclusive) for remote workspace not in idle hours. Grouping to write back-fill long-range lines with bootstream members - long-range inventory lines `workspace_identity` Columns may be missing, remote judges the primary key `workspace_key` Otherwise, it'll be filled back. `workspacePath` Recalculate local key cause member string (review) CR-01). We're going to finish it together. resumeTask Normal snapshot path `offPeakTaskId` Seal, synonyms with the legacy branch SG-01).

## D49 Create idle tasks in sessions (scheduled 2026-08-24, overturned) D30-4 It's... Create-via-chat Cut off)

feat/offpeak_v2 Restore v1 cut off 'Create via chat access free time ': the user gives angent to create idle tasks in a natural language in any session, and a timed task `CronCreate` Paradigm alignment - ** Unified Create Entry = OffPeak* and Cron* Brothers Tool Group**, angent segregation (tool separation "time trigger vs idle queue, undetermined execution time") and two bottom systems maintained D28 Independence. Grilling three-round board:

1. **Toolbed = `OffPeakCreate` + `OffPeakList`(read-only)**; Don't do it. update/cancel Tools. Modify the only entry: chat-cycle tailcard Automations idle tab editing form ()D30-7 Edit window period remains the same, running/Final by OffPeakEditView readOnly It's natural to read only.
2. ** Auto turn light `OffPeakCreate`** (with D45 Symptoms: free pool self amplification when a idle task is created; `OffPeakList` Retain Available (Alignment) D45 Keep CronList processing). Drop point: Turn from idle time toolDenylist From `["CronCreate"]` Expand to `["CronCreate", "OffPeakCreate"]`.
3. **cron autoturn allowed `OffPeakCreate`** (Current play: Users can use the "Strategic Time-Advanced Tasks" chain). Zooming protection is not counted locally, and the service level is the only authority. `POST /ticket` 3103, D38/D39 The spirit. Copying the trap: curon tool `assertNotAutomationTurn` In the opposite direction, OffPeakCreate can't be mixed in any of them. `AUTOMATION_MUTATION_TOOL_NAMES` Copy that.
4. ** Parameters**: `title`/`prompt` It will be filled;`permissionMode`/`model`/`thoughtLevel` Optional (agent overwrited by user-specific requirements), ** default = full automatic (yolo)/ `allowed_models` Last (assuming the order of the end-of-service is the strongest of the latest) / Highest of the reasoning**. Ask + allowedModels[0] + workspace default, D29-4/D34 Yes ** Intentional split**: the tool path is directed to the "speak or leave" no one's word - the Ask default council gives the mission the confirmation of rights in the middle of the night, contrary to the core values of idle time; The form path maintains a security default and alert line. The default resolution is at the end of a host (the Greyscale Configuration Readable); model pretentious at reference level, 3006 service end.
5. ** Title of session not frozen**: no copy of CronCreate `setCustomSessionTitle`- Most creations occur in the middle of any working session, and tasks run in their own new session()D30-8), is not tied to the creation session.
6. ** Static wheel tailcard** (cron equivalent ConversionTurnGroup line, refill after completion): Moon icon + Task title + Create a bitmap snapshot (#N in Queue, take your callback) + "Go to idle jobs" button `onOpenAutomationsMain(offPeakTaskId, "idle")` idle tab edits view. Do not subscribe to follow-up status, and history looks back to the issue of no expired live data.
7. **The entrance is limited to tools**: Automations Main View buttons do not move the entrance to the Newsk home page; `needsApproval: true` Copy cron (create consumption extraction amount).
8. **Doors prohibited**: greyscale uncut (D31)/ Remote workspace()D37-3/D48-B)/ subagent_child do not expose tools, session create/resume From Params `offPeakToolEnabled` Flag post (old host does not post a tool that is not registered)fail-closed); Half-turn greyscale to accept 'this session is the same on the face of this session '+ service-taken number fail-closed "Back," do not do turn-level greyscale recheck. D30-8 "Create non-premeditated dialogue, sessionId First run back to fill in 'no variables are affected -- tool creation is the same as form creation `OffPeakTaskService.createTask`. **2026-09-04 Supplement**: doorbar is a workspace-level fact and the authoritative carrier is changed to host to be used when angent client is ready `workspace/updateOffPeakToolPolicy`(old) CLI method-not-found Drop Ignored) Overwrite Legacy create/resume, v4 createSession Three paths with v4 cold recovery (subscribe non-parameter channel); per-request flag is retained as co-source redundancy. The card jumps as a sign of "compulsive refreshing after receiving navigation" (ent library without UI store); Do not do when refreshing failed found/missing Final, retip list loaded failed (review) CR-01).** Mid-turn greyscale**: handler closes to greyscale/defends directly back `offpeak_disabled` (a) The failure of stability and the absence of blank lists; Model precursor trim + case insensitive SG-02/03).

Joint amendments: spec §5 "Closed entrance" delete the entry "Create via chat access free" (composer moon switch and 429 toast guide maintenance already cut); § 7 explicitly does not synchronize the List. D30-4 The rest of the case (entry stifling, cutting, 429 toast) continues.

### D49-8 Revision: 3.12.2 Chat start without waiting for greyscale (2026-09-14)

This revision replaces the greyscale exposure judgement at the registration stage above: supported local Host only by service assembly and workspace type to register and not read remote configurations. Workspace Policy and legacy/V4 Creates and restores flag as a local capability channel. The greyscale closed/unknown model is still visible OffPeakCreate/OffPeakList; Actual creation into Host Handler before reading the greyscale, verifying the package and model, and only after adoption createTask/Take the number. Failure to maintain existing instruments of stability is wrong and does not create side effects. OffPeakList only checks current workspace local tasks. Page entry greyscale, remote unsupported, sub Agent The unregistered, idle wheel refuses to re-establish, approve and bind the guards. There is no need to refresh the meeting walker or to add a new configuration backstage.

(a) Original defect: duplicated greyscale resolution for registration and creation commands; Failure to cache leads to regular chat lines repeating waiting. Whether local capacity and account numbers can be created by the tool, the former should not wait for the latter.

## D50 Free-time jobs created in sessions bind and run in the creation of sessions (decided 2026-09-07, modified) D49-5 "and create a session without binding")

User claim: A idle task created in a session should be performed "on the basis of an existing session". Option B (fork session to inherit history at creation) rejected, selected A:** Logical alignment for CronCreate targetTaskId** - Ties the current session when creating, sends the session and sends the task to the original prompt. Six plates:

1. ** Always bound without switch**: in session `OffPeakCreate` always bind the current session(s)`boundSessionId` By CLI Port entered from the context of the tool, by `offPeak/create` Protocol to host, `repo.create` Write `session_id`;`conversation_id` Still waiting for the head run back to fill in and keep the "non-empty = ran over" contract. Form creation path remains unchanged, independent session() is still being created D30-8 The form continues to be in existence.
2. \*\* The default mode is maintained D49-4 : the difference with cron is visible — cron is snapshot of the moment of the session mode, writing back unsettled; User sessions are cut to full access and are maintained during free time. Users explicitly accept.
3. ** No frozen session title** (maintenance) D49-5: The binding is for a working session of the user.
4. ** Repeated bindings are rejected only unfinal**: this session is already available queued/running/paused Refusal to re-establish during idle missions (two unmanned prompt grabs the same session), which is allowed after the end of the mission; Unlike the Cron's "Preliminary rejection of a mission" (one-time assignment during idle hours). Deciding reuse `offPeak/list` Minimal snapshot (inclusive) sessionId/status), Query failed fail-closed.
5. ** Sending a crash first. **: Tie first and read first. tasks-index It's... `status === "running"`, busy is handed over directly to the dispatcher for retreat (30s double, maximum 15 minutes, no number of times), ** without touching any session configuration **. Reason: CLI `session/send` Refuse and issue -32010 prompt, but `setMode` There is no active turn check, writing configuration before crashing changes the permission mode for a user session quietly. The binding session has been deleted.
6. **Stop is cancelled**: The user point when the task runs in the user session Stop stops the job round and traces the result to map stopped `cancelled` The vote's invalid. User input into v4 queues during the task wheel is next.

UI Associated: Automations Free-time card footnotes and edit pages** bound session titles**`repo.list` Checking the library tables to get read-only `sessionTitle`, do not drop the library) with the editing page attached to Stop or cancel the hint; Add "will run in this session" to the chat wheel tailcard status line. Sidebar: Tie the session to the initial running stamp `offPeakTaskId` Grouping of free-time systems (%2)D48 Mechanism with cron targetTaskId).

Associated amendments: D49-5 in which "the task runs on its own new session without binding the creation session" is created only for forms; tech-design § 4.7 The distribution branch was changed from two to three (resume / bound-first-run / init).

## D50 Supplement: 2026-09-08 aircraft review response

- **CR-01**:`OffPeakCreate` \_Other Organiser modelInstructions Write still "fresh session /" NEW session / self-contained "prompt", with D50 Quite the opposite of binding the session. Changed to "late continues" THIS "conversion with the full history" and permission for prompt to quote the context in the session, but still to request that the delivery be specified (no one can be asked). Second-round aircraft review points out that there is a lack of control in the aircraft. `prompt` Parameters `.describe()` Leaks and modifications zodToJsonSchema Enter Model Visible inputSchema, conflicting with the tool description) has been synchronized and added JSON Schema-class writing claim.
- **CR-02**: CLI Port binding guards (D50-4 Read it. `offPeak/list`, the method is to show the cut-off top-20, more than 20 missions and the guards were released when the task was older. Second-round aircraft review indicates pre-screening and pre-screening. INSERT It's connected to the pick-up network. It's there. TOCTOU. Eventually, two layers: one. `OffPeakTaskService.createTask` We're going to prep the numbers. `repo.hasActiveBoundTask(workspaceKey, sessionId)` Accurate pre-screening (no repeat display list), hitback `client_validation / session_bound`;2 Only index for storage segment `idx_off_peak_bound_active ON (workspace_key, session_id) WHERE session_id IS NOT NULL AND status NOT IN final state` And send it through the pre-inspection side. INSERT It's rejected. It's also mapd. `session_bound`(The ticket is cancelled with the assignment, the service end is recovered by expiry without release of the interface). Indexing failed when the repository has duplicated a line, skipping the index only by pre-checking and waiting for manual inspection. host `offPeak/create` (a) The processor is no longer pre-screened; CLI Port Read top-20 The guards keep the fast path. CLI Translator to Stable Text.
- **SG-02**:`workspace/updateOffPeakToolPolicy` Synchronization failure only swallows -32601, other errors will make the client ready. Change to all errors Warn not to throw: Failure direction is fail-closed(CLI The default means of non-registration) is not worth blocking the start-up.
- **SG-03**: default reflections by `defaultLevel ?? levels[0]` Change to top of the known strength table (max > xheigh > high > medium > low > mine > nohink > none) D49-4 "Strategic" caliber; Only return when the directory is named by unknown name defaultLevel First. User board: highest priority over directory defaultLevel.
- **SG-01 No change**: greyscale closed without startup CLI Send `enabled:false` Yes. D49-8 The defined session tool face is unchanged + the service fail-closed "and push the truth." Yes. pre-push It's hard to narrow down when we get back.

## D51 Turn turn ban Bash background execution (decided 2026-09-07)

Question: When the backstage Bash command is completed, `runTaskNotificationBatch` There will be another round of notifications to turn without the turn `turnExecutionModel`/`offPeakTaskId`; The session model has been restored to user processer when it ends or fails, and this round of complete anent loop runs on the user 's own package without any user operation (D33 The billing border is bypassed.

Decision-making: ** without notice turn 's attribution, turn back back on the backstage**-`bashHandler` Read it. `context.offPeakTurn`: Visible `run_in_background` Throwable `ToolExecutionFailed`(tips to front track rerun), switch backstage over time (show)`isBashAutoBackgroundEligible`) is closed at the same time, and the long command is processed over time at the front desk. With subagent runner `BACKGROUND_UNAVAILABLE`(Turn during free time refuses backstage) Agent) symmetrical, two backstage entrances are unified during free-time rounds fail-closed.

Not: Notification turn with model/delayed (need to cross turn to hold temporary certificates, and D33 (b) Clearing border conflicts; No impact (walking user provider, backstage).

## D52 When busy, turn ban SendMessage and WorkFlow (decided 2026-09-14). hotfix/3.12.2)

Question ZCT-2099408932463325184 3.1.2.1: Lord Agent Use it. `SendMessage` Rerun finished items Agent I don't think so. `subagent/runner.ts` It's... `resumeTerminalAgentInBackground → runBackgroundAgent` Only signal, no free time wheel. `subagentModelOverride`;`runExploreAgent` The model resolution falls back when no override, profile no visible model `getSessionModelSelection()` and D33 Make permanent selection a user Provider, and then the running wheel is fully included in user coding Plan. 3.11.2 Same path with runner reading `turnExecutionModel` Still idle plan, provider remodel 1 ccc89c5d4..eb8b9deee5 I'm going back. And the same path. `Workflow` Script Session by `script-workflow-child-runtime` Select to build a model by parent session. The path has been bypassed simultaneously. D51 It's... `modelOverride.background === "deny"` Check (no) modelOverride There's no deny.

Decision-making: ** Do not replace running paths, directly ban these two tools during idle hours** (user board). The third level is the same D49: turn denylist (core `OFF_PEAK_MUTATION_TOOL_NAMES`, V4 `prompt-turn.ts`, legacy `server-operations.ts` Increase the value to `["OffPeakCreate","SendMessage","Workflow"]`) hide tools; Handler reuse `assertNotOffPeakTurn` Throwable `PermissionDenied` And hint to use the front desk instead. Agent;`isOffPeakCreateRestrictedTurn` On the other hand, the Denylist's background recognizes only the OffPeakCreate sentinel (the old host-sented Denylist may not have brought new tools). Inner wheel of free time Agent All front desk syncs are completed, SendMessage has no other useful uses and no functional loss is disabled.

Do not: reume path override (with D51 (b) The backstage deny semantic conflict, which requires a separate front desk waiting for a solution; Title generation following current cycle model (`session-title.ts` Still take the permanent option, with one small request per session, to be handled separately).

## Queue to be discussed

(All recovered, final form found) `spec.md`.)
