# MR! 1466 Busy Tasks Off-Peak Task) complete change combo

> This paper is based on **MR ' s true Git boundary**,** final code behaviour**,** test coverage** and ** known gaps** combo without miswritten early scenarios, mid-state submissions or document visions as having landed. Inventory time: 2026-07-21; MR:`!1466`; Target branch: `main`; Source branch: `feat/off-peak-task`. **2026-07-23 Follow-up portal**: D44 Deleted Off-Peak Special purpose `awaiting_approval` Type/Repo/UI/Notification shell. These are mentioned below at the historical boundary of the reset MR Head; Current behavior by `spec.md` with the code: permission/elicitation Only ordinary session, Off-Peak Keep it together. `running`, the current turn does not cut provider.

## 1. Audit coverage and findings

### 1.1 Accurate Git Boundary

| Item                  | Value                                                                                |
| --------------------- | ------------------------------------------------------------------------------------ |
| MR                    | `!1466` — `Draft: feat(off-peak): free time tasks Off-Peak Task`                     |
| Base SHA              | `14a62011d582ccbd20ef4c274892ae0dea076bd9`                                           |
| MR Head SHA           | `cc3980d2a1f1523f362cb1a6e80d5ba2482cc5b7`                                           |
| Contrast range        | `14a62011d582ccbd20ef4c274892ae0dea076bd9..cc3980d2a1f1523f362cb1a6e80d5ba2482cc5b7` |
| Number of submissions | 60 (55) non-merge +5 branch syncs                                                    |
| Number of documents   | 115                                                                                  |
| Lines                 | `+14,429 / -1,707`                                                                   |
| MR Status             | Draft, Open, no conflict. Recent Pipeline in manual/blocked                          |

Local branch currently includes extra `5c6d0e9d7f chore: release v3.5.3-alpha.0`. It is not in the MR Head mentioned above and therefore does not include the MR changes in this document. This article itself is the product of an audit of this remote Head, excluding 115 original changed paths; If the text is subsequently inserted into the source branch, the number of MR files will increase accordingly.

### 1.2 One sentence result

This MR adds a set of local "one-time free time jobs" products to the desktop: users take service-end numbers first, clients sustain jobs and rotate bills, and service-ends release and send independent Schedulers to the payload target workspaceKey Local Host, Host creates or reuses a normal PixCode Session, and only temporary injections for the automatic round `builtin:offpeak-idle-plan` provider; Capable type encountered `429/3105` It's always been done. `Retry-After` Unlimited waiting without exhausting the ordinary re-test budget, paper `3102` The ticket is exchanged and the session continues and the document is written off after the end of the assignment.

### 1.3 Actual scope of this MR

The core scope includes:

- Off-Peak Type of area, SQLite table, Repo status machine, service-end ticket client, synchronization and write-off services.
- desktop scheduler → main → window Local Host → workspaceKey Agent The pie's closed.
- agent/CLI ................................................................................................ `429/3105` Waiting and `3102` Re-run mark.
- Creates, edits, lists, History, sidebar groups, notifications, greyscale and limit controls in Automations.
- A global " stay awake while running " setting.
- mock gateway, single survey, service integration test and two WDIO E2E.
- Documentation, decision-making records, review case catalog, overriding matrix.

Two non-core but indeed MR changes are also being carried out:

- GitLab CI allows API source triggers part of the manual test/build link.
- `mise run dev` Use Independence `~/.pixcode-dev-home`, separate the production data catalogue.

## 2. Semantics of the final product

### 2.1 Objects seen by users

- A free-time mission is a one-time mission, not a cron, and not a repeatable task.
- Fills in the title, entries, items, permission mode, free-time model and reasoning slots when creating the task.
- Service-end pick-up number is completed if the creation is successful; The dialogue will not be created immediately.
- Service document entry `ready` (b) Only after the release; Creates a normal session when first sent.
- 3 New ticket may be replaced after the expiration of the hours performance segment and the original session continues to be used.
- There is always only one logical mission record at the local level; The new ticket will overwrite the current `server_ticket_id`, no new task will be added.
- History displays a maximum of 1 row for a task, which will not be carried out in 3 hours or in a ticket.

### 2.2 Users visible programr and actual request programr

This is Ben MR's most confusing border:

| scene                                    | Model selection bar/Session Resident Model                                | Current Request Real Use                                                                                       |
| ---------------------------------------- | ------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------- |
| Send creation session on first free time | The default model for the user workspace; Keep whole `providerId/modelId` | This auto-execut turn temporary use of embedded `builtin:offpeak-idle-plan`                                    |
| Follow-up ticket splits                  | Still a user resident model for the same session                          | Run, turn, and use it temporarily. `builtin:offpeak-idle-plan`                                                 |
| Auto turn after                          | Restore user-based model                                                  | Follow-up general message user program                                                                         |
| Auto turn trigger not yet finished       | The model bar still shows the user-based model                            | ** Currently achieved is still the same idle-plan Turn, permission will not switch**                           |
| Auto turn user supplement during busy    | The model bar still shows the user-based model                            | The message is lined up; Auto turn clean overlay and restore the model only after the dry, so use user program |

The multiple provider user's session resident model is not " available for the first provider". host call before first dispatch `workspace/readState(preferWorkspaceDefaults=true)`, select the full model references that are still in the avilable collection in the following order:

1. `modelCatalog.defaultModel`
2. `modelCatalog.lastUsed`
3. `settings.model.current`

Candidatures `builtin:offpeak-idle-plan` Skipping; No candidate failed with a permanent failure. Create a model in the form only to determine idle-plan Automatic turn model, does not overwrite session resident model.

### 2.3 Assk Approval Real Landscape Status

The program document says: sensitive operation access. `awaiting_approval`, with the indication that "you will continue to use your own package quota" and then cut to the user programr.

**MR Head production code did not complete this link:**

- Repo already exists `setAwaitingApproval()` Share-sharing status, UI Budge, card action and system notification are also reserved. `awaiting_approval`.
- But there's no connection to production. `setAwaitingApproval()`.
- Nothing. Off-Peak Special application handler, and no post-authorization transition processor.
- There is no running time hint for "continue to use your own package quota".
- The permission request is still the current automatic turn, and the turn `turnRuntimeModel` It's not until the border is cleared until it's turned, so it's still going to go on after approval. idle-plan provider.

And so... `awaiting_approval` It is more like a "modeled, rendered, unconnected run-time event" and cannot be accepted according to completed capacity.

### 2.4 What exactly is "Queue"?

There's a three-tier line. We can't mix it into one. FIFO:

| Layer                          | Save Location                       | What's the platoon?                                                           | Authority                                 |
| ------------------------------ | ----------------------------------- | ----------------------------------------------------------------------------- | ----------------------------------------- |
| Server ticket queue            | Off-Peak Service                    | User picked up ticket, return `position` ♪ And turn at the low peak ♪ `ready` | Authority to enter the order of free time |
| Scheduler can send out queues. | Local `off_peak_tasks` +claim field | Synchronized as `schedulable=true` \_Other Organiser `queued_at` Recognition  | Home host distribution order              |
| Dialogue Message Queue         | session/agent Current Run-time      | Normal prompt for backup from anent busy                                      | Only the order of messages in the session |

`next_poll_at` Although written in the tasksheet, the current service uses a shared timer to drive a whole batch of non-final ticket questionnaires, not a stand-alone timer for each task.

## 3. Full chain structure

```text
Renderer / packages/ui
  │
  │ IOffPeakTaskService RPC
  ▼
Window Local Host Process
  ├─ OffPeakTaskService ──────► OffPeak Server
  │    ├─ availability             GET  /ticket/availability
  │    ├─ take number              POST /ticket
  │    ├─ batch sync               POST /ticket/status
  │    └─ settle outbox            POST /ticket/:id/settle
  │
  ├─ OffPeakTaskRepo ─────────► tasks-index.sqlite / off_peak_tasks
  │
  └─ PixCodeTaskService / Agent session
         ▲
         │ OffPeakRun routed to the window Local Host owning the workspaceKey scope
         │
Desktop Main Process ◄──────── Scheduler Utility Process
  │                              ├─ 20s tick
  │                              ├─ recover interrupted claims
  │                              ├─ claim schedulable queued rows
  │                              └─ transient dispatch backoff
  │
  └─ powerSaveBlocker (global setting)

Agent / pixcode-cli
  ├─ persistent session model = user's workspace model
  ├─ per-turn catalog/model overlay = builtin:offpeak-idle-plan
  ├─ POST /api/v1/off-peak/anthropic/v1/messages
  ├─ 429/3105 + Retry-After => wait and retry without budget consumption
  └─ 400/3102 => stable expired marker => host requeues same task/session
```

Boundary description:

- Scheduler and host open the same. tasks-index SQLite, but through service claim and status guard.
- Main only forward dispatch messages and manage system capabilities, not carried ticket/session Business status.
- Relay, mobile remote, desktop main do not add a new state source.
- still go. `desktop-continuous`; Ben MR did not spread the replayable cell phone resume semantics to the desktop link.

## 4. Two-axis status machines

### 4.1 Client Task Status

```text
                         ┌──────────── Pause ────────────┐
                         │                               ▼
create + take ticket ─► queued ── server ready ──► claimed ── dispatch ─► running
                         ▲             │                │                  │
                         │             └─ claim fail ───┘                  ├─ success ─► completed
                         │                                                ├─ failure ─► failed
                         │                                                ├─ cancel ──► cancelled
                         │                                                └─ 3102 ────► queued
                         │
                         └──────── Continue / retake ◄──── paused

Reserved but not connected: running ── permission request ──► awaiting_approval
Final state: completed / failed / canceled, all irreversible.
```

Client seven-state:

- `queued`: Signed, awaiting service ready, or re-numbered after restarting/resuming.
- `paused`: Users stop local distribution; The service ticket itself will continue to age.
- `running`: host accepted `sendPrompt` Send and Return ACK.
- `awaiting_approval`: Fields and UIs have been reserved and production links are not available.
- `completed`,`failed`,`cancelled`: Final.

### 4.2 Service ticket status

```text
POST /ticket
    │
    ▼
  queued──low peak and it’s turn──► ready──first messages admitted──► active
                           │                              │
                           ├─ ready TTL expires ────────────► expired
                           └─────────────────────────────► settled ◄── client settle
                                                          ▲
                       active 3h expired ─► expired ───────────┘ (exchange tickets to continue running)

The query may also get not_found.
```

### 4.3 Two-axis Maps and Important Differings

| Service state | Local Sync Action                                                      | Client Common Status                                                     |
| ------------- | ---------------------------------------------------------------------- | ------------------------------------------------------------------------ |
| `queued`      | `schedulable=false` Write                                              | `queued` or `paused`                                                     |
| `ready`       | `schedulable=true` Wake up, Scheduler.                                 | `queued`, then send it.                                                  |
| `active`      | Maintain activated snapshots                                           | Usually. `running`                                                       |
| `expired`     | Queued missions automatically return; Running by messages `3102` Close | Back `queued`                                                            |
| `settled`     | Clear dispatchable snapshots                                           | It's usually final; Unexpected initial state of affairs may be in place. |
| `not_found`   | Current sync Ignore, not automatically retake                          | Possible detention; User Continue triggers retrieving                    |

Significant deviation: Local `running` Yes. `sendPrompt` Back ACK , and whether the gateway actually goes through the messages fine valves after. So I met him. `429/3105` When waiting, UI shows running instead of a stand-alone "service-end capacity queue."

## 5. Data modelling and sustainability

### 5.1 Primary Keys and Identity in Fields

- `offPeakTaskId`: local primary key, also stable as service end `task_id`; Multi-ticket does not change.
- `serverTicketId`: current service-end paper; Each retaken number overwhelms.
- `conversationId` Host: PixCode task id; First dispatch and then backfill.
- `sessionId`: Agent session id; Fill back after first execution and run back.
- `workspaceKey = workspaceIdentity?.trim() || workspacePath`: Identity isolation, key.
- `workspacePath`: True path syntax for documents, cwd, displays, etc.
- `workspaceIdentity`: Remote identity fields are kept by type and protocol, but the product UI prohibits idle tasks when remote workspace is created.

### 5.2 `off_peak_tasks` Table

Store at Existing tasks-index SQLite. Connection Enabled WAL,`synchronous=NORMAL`,`busy_timeout=5000`.

| Columns                        | Meaning                                                         |
| ------------------------------ | --------------------------------------------------------------- |
| `off_peak_task_id`             | Stabilize the main key/server                                   |
| `server_ticket_id`             | Current ticket id                                               |
| `title`                        | User Title                                                      |
| `conversation_id`              | PixCode task id                                                 |
| `session_id`                   | Reusable Agent session id                                       |
| `prompt`                       | Instructions                                                    |
| `permission_mode`              | build/edit/plan/yolo Wait for the current                       |
| `model`                        | idle plan Auto turn model                                       |
| `thought_level`                | Logo slots; Incremental migration supplement                    |
| `workspace_key`                | Workspace Isolation Key                                         |
| `workspace_path`               | Actual Path                                                     |
| `workspace_identity`           | Optional Remote                                                 |
| `status`                       | Client Seven-State                                              |
| `queued_at`                    | Local FIFO Sort Time                                            |
| `started_at` / `ended_at`      | Life cycle time                                                 |
| `failure_reason`               | Reason for failure                                              |
| `files_changed`                | best-effort Number of documents changed                         |
| `settled_at`                   | Service-end write-off ACK Time                                  |
| `history_deleted_at`           | History Logically delete time; Incremental migration supplement |
| `registered_at`                | Query successful time                                           |
| `schedulable`                  | Local snapshot of servicer ready                                |
| `queue_position`               | Service Queue Position                                          |
| `next_poll_at`                 | The next round of interviews suggested by the service           |
| `claim_running` / `claimed_at` | Scheduuler recognizes the lock and the time                     |
| `attempt_count` / `last_error` | Sending records/diagnostic fields                               |
| `created_at` / `updated_at`    | Local audit time                                                |

Index:

- `(status, queued_at)`: Status filtering and FIFO Claim.
- `(workspace_key, status)`\_Other Organiser

### 5.3 Mechanical guards for Repo

`OffPeakTaskRepo` Achieved:

- Initialized scale, incremental `ensureColumn`, row domain map.
- create/list/get/physical delete/History tombstone.
- Non-final and active statistics.
- Only `queued/paused` Editable.
- Updates the service 's Scheduling snapshot.
- `BEGIN IMMEDIATE` In-service FIFO claim;10 min claim is considered stale and can be reclaimed.
- `markRunning` Accept only queued, first time/session field `COALESCE` Reservations.
- `markTerminal` It is prohibited to overwrite the end result with lateness.
- The conditions of the event, use, release claim.
- Start recovery: cut off claimed/running \_Other Organiser
- `requeueForContinuation`: Retain the change of ticket and keep it. task/session.
- Uncancelled terminal outbox queries and `markSettled`.

## 6. Key time series

### 6.1 Creation and extraction numbers

```text
UI                    Host Service             Off-Peak Server          SQLite
│ createTask(params)       │                          │                    │
├─────────────────────────►│                          │                    │
│                          │ generate stable task_id  │                    │
│                          ├─ POST /ticket ──────────►│                    │
│                          │◄─ ticket/state/position ─┤                    │
│                          │                          │                    │
│                          ├─ INSERT task ────────────────────────────────►│
│                          ├─ start sync / wake if ready                  │
│◄─────────────────────────┤                          │                    │
```

- The order is " Service-end pick-up is successful before it falls into the local library ".
- Advantages: Failure to pick a number does not leave a false assignment.
- Risk: SQLite insert failed after the number was taken, leaving the service orphan ticket; There is currently no active settle compensation.
- Service Return `ready` , which will wake up immediately, without waiting for the next 20 seconds.

### 6.2 Initial distribution with session creation

```text
Sync Service       SQLite/Scheduler       Main       Window Local Host       workspaceKey Agent
│ ticket=ready          │                  │              │                    │
├─ schedulable=true ───►│                  │              │                    │
├─ wake scheduler ─────►│                  │              │                    │
│                       ├─ transactional claim             │                    │
│                       ├─ OffPeakRun ─────►│─────────────►│                    │
│                       │                  │              ├─ read workspace model
│                       │                  │              ├─ createTask(model=user default)
│                       │                  │              ├─ build idle-plan turnRuntimeModel
│                       │                  │              ├─ sendPrompt ───────►│
│                       │                  │              │◄─ dispatch ACK ─────┤
│                       │◄─ success ───────│◄─────────────┤                    │
│                       ├─ markRunning(session/task ids)                        │
│                       │                                  Agent turn continues │
```

`running` For distribution. ACK, instead of the model having produced token, or the service-side messages have passed the capacity fine valve.

### 6.3 Single-wheel model coverage and restoration

```text
workspace catalog/model                  turn overlay
        │                                      │
        ├─ snapshot previous selected model    │
        ├─ setTurnOverlay(offpeak provider) ──►│
        ├─ setModel(offpeak model, transient)  │
        ├─ run automatic prompt                │
        │                                      │
        ├─ turn terminal boundary              │
        ├─ restore previous model              │
        ├─ clearTurnOverlay / clear secrets    │
        ├─ emit ready                          │
        └─ drain queued user messages using restored user provider
```

- Workspace overlay and turn overlay to layer save; The workspace hot refreshing will not overwrite the running turn overlay.
- This programvider configuration is only injected in memory without writing workspace datalog, session durability or disk.
- Injection and recovery are not normal. model-change UI event to avoid a model bar flashing into Idle plan.
- If the original model is removed during the automatic turn, you will first clear the temporary overlay of the key and then return from the latest datalog.
- Take the other one while you're on the bus. `turnRuntimeModel` It's... sendText It's gonna be rejected, Scheduler sees it as a transmission failure.

### 6.4 `429/3105 + Retry-After` How to achieve this

```text
Agent adapter              Off-Peak messages endpoint
     │ request attempt                  │
     ├─────────────────────────────────►│
     │◄─ HTTP 429, code=3105,           │
     │   Retry-After: N seconds         │
     │                                 │
     ├─ classify only when providerId == builtin:offpeak-idle-plan
     ├─ delay = min(parsed Retry-After or 60s, 5min)
     ├─ abort-aware wait
     ├─ do not consume ordinary retry budget
     └─ retry same provider request ───►│
```

Attainment point:

- `offpeak-retry.ts` Only `providerId=builtin:offpeak-idle-plan` Entry into force, normal provider not affected.
- Naked. HTTP 429, business code 3105 are classified as `queued`.
- There's nothing to solve. `Retry-After` is the default 60 seconds; Waiting one time for up to 5 minutes.
- I'm sorry, general runner, but I'm sorry, but... attempt/Maintaining line decision-making, allowing capacity to wait for normal retry Bridget, sustainable detection.
- stream runner only tries safely when it has not crossed the visible output boundary, avoiding repeating the output to the user.
- Wait uses abort signal, can be cancelled, not interrupted sleep.
- Programe it to recoverable rate-limit Fault, cause is as follows: `ModelRetryReason.OffpeakQueued`.

### 6.5 `3102` It's due and running.

```text
messages 400/code=3102
      │
      ▼
adapter: non-retry + append stable marker "off-peak-ticket-expired"
      │
      ▼
host terminal observer detects marker
      │
      ├─ requeue same offPeakTaskId, preserve conversationId/sessionId
      ├─ POST /ticket for a new ticket
      ├─ overwrite serverTicketId/scheduling snapshot
      └─ scheduler later resumes same session with continuation prompt
```

- The new contract code is 3102; The adapter remains compatible with the old gateway's 3001 for rolling distribution.
- Rerun using fixed English reference program and re-applies original mission mode/thought level.
- It's the same, the same, the same, the same. Locally does not save ticket history.

### 6.6 Pause, Continue, Cancel, Delete

```text
Pause:
  queued ─► paused, preventing the local scheduler from dispatching; the server ticket is not paused and may still be ready/expired.

Continue:
  paused ─► Query the current ticket
             ├─ queued/ready/active or query failure: reuse the current ticket
             └─ expired/not_found/missing ticket: POST /ticket again
           ─► queued

Cancel:
  local terminal cancelled first
  ├─ best-effort stop active agent task
  └─ best-effort settle; failure is left to outbox to try again

Delete:
  cancel + best-effort settle
  └─ physical DELETE local row

Delete history:
  Only write history_deleted_at; the task, session, and execution fields are all retained.
```

Delete has a clear risk that if the settle fails under network error/5xx and then the row is removed physically, the local outbox base is removed and no automatic supplement can be made.

### 6.7 Restart recovery

```text
desktop/scheduler restart
  └─ recoverInterrupted(now)
       ├─ stale claim/running → queued
       ├─ release claim fields
       ├─ preserve session/task identity
       └─ wait for valid/retaken ticket and resume
```

## 7. Service-end interfaces, assurance and error syntax

### 7.1 Five conceptual endpoints

| Purpose                    | Method and Path                               | Caller                   |
| -------------------------- | --------------------------------------------- | ------------------------ |
| Create qualifying snapshot | `GET /api/v1/off-peak/ticket/availability`    | host service             |
| Take the number.           | `POST /api/v1/off-peak/ticket`                | host service             |
| Batch checks               | `POST /api/v1/off-peak/ticket/status`         | host service             |
| Write-offs                 | `POST /api/v1/off-peak/ticket/:id/settle`     | host service             |
| Model Message              | `POST /api/v1/off-peak/anthropic/v1/messages` | anent temporary programr |

Only a few ticket management interfaces for the " four interfaces " in early documents; After adding avialability, the product link should be understood as four ticket JSON interface plus a model endpoint.

### 7.2 Qualifications

- ticket JSON Interfacing unified belt `Authorization: Bearer <PixCode JWT>` and `x-coding-plan-api-key`.
- Messages peer is still with `X-Off-Peak-Ticket-ID`.
- JWT From credential key `pixcodejwttoken` Read.
- Coding Plan Key parsing with current projectr family and self-described compliance: account-plan Reads the selected provider original of the personal package `apiKey`, account program Team runtime-key Help generation `${apiKey}.${secretKey}`.
- Start Plan, API Key Mode, Unselected, Active Outlook does not match the selected family, disabled/stale Both refusals; UI, ticket client and per-turn Runtime shares the same host credit snapshot, which prohibits scanning or backing back to an arbitrary cache.
- Missing JWT, Coding Plan Key, freetime model or user workspace model all generate a typology to avoid meaningless repeats.

### 7.3 Analysis and Timeout

- One request for 10 seconds timeout.
- Use Zod loose/passthrough, allows service-ends to add fields.
- `position: null` It will be standardized into fields default.
- `next_poll_after` Read in seconds and convert to milliseconds.
- It's also compatible with nudity. JSON and `{ code: 0, data }` Envelope.
- Watch status send up to 100 picket; Overwhelming and recording warn, not unpacking.
- avilbility returns `can_take_number=false` But it's missing. `next_take_at` It's a bad time to throw a dirty response. UI Press D43 fail-closed Wait for the next successful refreshment.

### 7.4 Main business code

| HTTP/Business code | Processing                                                                              |
| ------------------ | --------------------------------------------------------------------------------------- |
| `3101`             | Unqualified, created failed, presented by UI for matching error                         |
| `3103`             | (a) Current undesirable number/limit, update aviality; Do not drop local permanent bool |
| `429` / `3105`     | Messages capacity queue, press Retry-After Waiting and not consuming normal             |
| `400` / `3102`     | ticket is not available. Stable. Marker, change of ticket.                              |
| legacy `3001`      | Only as old gateway compatible, same as 3102                                            |

## 8. OffPeakTaskService: pick-up, synchronization and write-off

### 8.1 External Services

`IOffPeakTaskService` Exposure:

- `getTakeNumberAvailability`
- `createTask`
- `cancelTask`
- `pauseTask`
- `continueTask`
- `deleteTask`
- `deleteHistory`
- `updateTask`
- `list`
- `get`

I don't know what you're talking about. The numbering, rotation, renewal and write-off remain at the service level.

### 8.2 Synchronization cycle

- Timer will be maintained only when there is a relevant non-final assignment or a final write-off.
- Normal rounding interval between 5 seconds and 5 minutes, priority service `next_poll_after`.
- Synchronising failed from 10 seconds index retreat.
- A batch synchronises all non-final ticket current.
- Update when reready `schedulable=true` And ask for a wake-up call, Scheduler.
- When you change into an expiated retake; Paused ticket does not automatically retake, waiting for user Continue.
- `not_found` (a) is currently neglected; Do not automatically retake in context sync.

### 8.3 End-of-life settle outbox

- Final write and service settle separate to avoid network errors blocking local completion.
- Not available `settled_at` The final task will be repeated.
- 4xx of settle is considered to be no longer available/ needn't retry and reset locally; Network error and 5xx keep outbox.
- settle API It's designed to be Zen, etc.

### 8.4 Multiple Windows Host Status

Each Local Host window may start its own sync Loop and access the same SQLite. One Local Host can load more than one at a time. workspaceKey; Workspace service scope does not correspond to an independent Host process. Repo Status and Server API They're all just waiting, so they don't just destroy the state, but they're going to repeat it. status/settle (a) Requests; There is currently no master or sole global sync owner.

## 9. Scheduler, Main, Host and Session

### 9.1 Scheduler

- Re-use existing office procedures, but Off-Peak There is an independent message type, a Repo table and a status machine.
- tick per 20 seconds; Do not skip the cron misfire rule.
- Start first `recoverInterrupted`.
- `claimDue` Only claim `queued + schedulable`Press `queued_at` FIFO.
- in-flight Set for release upon withdrawal; Late results are settled only by task id and not dependent on the memory context.
- Most does not exist, is busy, is not available for a while, is an index exit of 30 seconds, maximum of 15 minutes.
- I'm sorry, I'm sorry, but I'm sorry.
- Final guards will drop the late delivery and avoid overlaying. cancelled/completed/failed.

### 9.2 Main Route

- Put the Scheduler. `OffPeakRun` The route to the host that corresponds to the workspace.
- Put the host's `OffPeakRunResult` returns the scheduler.
- Receives the host's Scheduler make request.
- Do not sink a session, ticket, queue or snapshot to the main.

### 9.3 Host distribution

- Off-Peak Runtime laziness initialization, reuse of host assembled credential, provider, coding-plan, task service.
- First dispatch: Read the workspace default model, explicitly create a deferred session with a user model, then send the original prompt.
- Run: resume original session, send fixed reference program.
- Each segment is constructed new. `turnRuntimeModel`, ticket id writes in header.
- Press input/trace id Subscription to multilateral outside, after completion best-effort Statistics changed.
- outcome `success` → completed;`stopped` → cancelled; Other failed; If you fail ticket-expired Marker does not end up moving the retrieving number to continue.

### 9.4 Multicycle Dialogue Logic

```text
Task row T (stable)
  ├─ Ticket A ── automatic turn 1 ──┐
  ├─ Ticket B ── resume turn 2 ─────┼──► one conversationId / one sessionId
  ├─ User queued prompt ─────────────┤    persistent user model
  └─ Ticket C ── resume turn 3 ──────┘    idle provider only per automatic turn
```

- I don't know. task/session One more.
- The session is used for regular conversations between and after automatic turn.
- The session is a workspace model for users; idle-plan Just turn overlay.
- Follow the existing session Queue while user adds messages to ant busy without creating another one Off-Peak Queue of tasks.

## 10. Greyscale, holstery and line control

### 10.1 Client ' s Greyscale Configuration

\_Other Organiser `configs.offPeak`.

- `enable_offpeak_task === true`
- `allowed_models` Non-empty

Both are satisfied to expose the new capacity. This is the first time that you can get a new profile. Configure only product exposure and white list of the idle model and no longer carry static free of charge.

### 10.2 Coding Plan Decision

- Most disassociation support; Ender, no more. broad-scan provider registry.
- PixCode Personally, individually and individually supported by an individual program Team; Start Plan, API Key Mode, Unselected, Login Programr Unsatisfactory, disabled/stale Connection is excluded.
- Click to show the informationinfo toast that lasts about 8 seconds, the top right corner, and can execute Upgrad action when there is no suitable plan to lock.
- Tables and New Task Template entry is used again for the same support and verify that the support still corresponds to the current selection.

### 10.3 Service-end real-time level D39

- `GET /ticket/availability` It's an instant snapshot.
- Only the request was successful and `canTakeNumber=true` It's just a way to let it go. false, loading, unknown or failed are all ash.
- UI'S HERE. `nextTakeAt + 100ms` Arrangements for updating.
- When avilability query failed, loading or unknown fail-closed; Next time, you can successfully refresh the truth and resume the entrance.
- Really created still POST `/ticket` For final authority.
- When you encounter 3103, you refresh snapshot, but do not permanently write to local configurations by " depletion ".

### 10.4 Substitute D36 Programme

MR achieved in the middle `limit.max_tasks/sliding_window` Static Configuration and Press Local `createdAt` The prejudicing door. It's written accordingly. E2E. D39 The final code was changed to servicer avilbility; Can't read history when it's submitted. D36 When the status quo is.

## 11. Mark Gateway and Development Validation

### 11.1 Conduct

- Default Fixed Port `45197`, can be overridden with env.
- When more host grabs port, the starter encounters `EADDRINUSE` There is already a gateway that will be reused.
- Status by access clock inertity: granted ready active expired/settled.
- Retake old ticket expired at the same time.
- Support for avalibility, take, watch status, settle and messages.
- It can be injected in the front N 429/3105, the first N take 3103, the obstruction of the aviality.
- The first message message is requested to activate the ready ticket.
- Full offline testing can be done with a fixed response, and can also be represented to a real person Plan Upstream.
- Agent mode will really deplete users Plan Key, should be developed/demonstrated only.
- Detach from proxy hop-by-hop headers; Upstream failed to return 502.

### 11.2 Environmental variables

| Variables                                    | Role                                      |
| -------------------------------------------- | ----------------------------------------- |
| `PIXCODE_OFFPEAK_MOCK`                       | Start mock                                |
| `PIXCODE_OFFPEAK_MOCK_PORT`                  | Overwrite Fixed Port                      |
| `PIXCODE_OFFPEAK_MOCK_READY_DELAY_MS`        | Queued to ready delay, default 15 seconds |
| `PIXCODE_OFFPEAK_MOCK_READY_TTL_MS`          | Ready is not valid, default 5 minutes     |
| `PIXCODE_OFFPEAK_MOCK_ACTIVE_MS`             | Active duration, default 3 hours          |
| `PIXCODE_OFFPEAK_MOCK_QUEUE_429_COUNT`       | Messages before N 429/3105                |
| `PIXCODE_OFFPEAK_MOCK_QUOTA_COUNT`           | Take ex N back 3103                       |
| `PIXCODE_OFFPEAK_MOCK_AVAILABILITY_BLOCK_MS` | Avilability, not for the time being.      |
| `PIXCODE_OFFPEAK_MOCK_RETRY_AFTER_S`         | Retry-After, Default 5 seconds            |
| `PIXCODE_OFFPEAK_MOCK_NEXT_POLL_S`           | Next_poll_after, default 5 seconds        |

WDIO Manage streaming to set ready delay to 60 seconds to avoid pre-managing tasks during UI operations; Amount pre-gate Spec sets the avilbility block to one hour.

## 12. UI Changes

### 12.1 Automations Main View

- Increase in idle capacity/data `All / Scheduled / Idle-time task` Three tabs.
- The freetime task is displayed in two series of card grids.
- Precedence for card sequencing: running ailing appropriating paued failed completed cancelled; Same sort of thing as old and new.
- Different states provide menus: Pause, Continue, Cancel, Delete, Go to session, etc.
- Queued Show Service `#N in queue`; Show pused `#N Paused`.
- Existing scheduled status retained; `AutomationEditView.tsx` . Many of the super-diffs come from format reordering and sharing project options access, not page-wide business rewrite.

### 12.2 Create/edit forms

- Only locally available workspaces can be selected from the current desktop; No longer mixes into recent, remote or unusable items.
- Titles and Instracts will be filled.
- - I'm sorry, sir. build/edit/plan/yolo; UI Actual Default Constant is `build`.
- Shared Type Comment still writes default `"default"`, which is not consistent with UI 's real default, is the document 's comment obligation.
- Models can only be selected `allowed_models` Medium idle-plan Models.
- GLM-5.2 Presentation `max/high/nothink`Default `max`.
- Create page and Automations page mirrors global keep-awake switch.
- Leave the dirty draft confirmed by Discard.
- Show when first submitted in non-yolo mode full-access hint, but hint does not block the submission.
- queued/paused Editable; running/Final locking; The project for which the task has been created is irrevocable.

### 12.3 History

- One task has only 0 or 1 History aggregating line.
- None `startedAt` Or already. `historyDeletedAt` Do not show from time to time.
- completed → Succeeded; failed → Failure; cancelled → Skipped; The rest of you started the state in .
- A minimum of 1 minute is displayed in the database.
- Action: Go to session, Delete history.
- Delete history unrecognized/Undo, only tombstone.

### 12.4 Sidebar and New task entrance

- Add foldable desktop grouped sidebar `Idle-time task` System groups, cross-project aggregation tasks and display quantities.
- Click on a message to enter the session; No session returns the Automations equivalent.
- New task adds idle banners and templates to an empty card, which can be used to jump to the creation page with a pending draft.
- The banner closes only at the current Renderer session, without a start-up lasting.

### 12.5 Notifications, dialogue boxes and Toast

- Only desktops can listen locally to changes in the edges and send system notifications.
- The first load creates only baseline, without a copy of the historical notice.
- System Notification by task/status (b) Heavy weight; Cancelled doesn't notify.
- The waiting notification code exists, but it is not activated from a real permission stream because it is not operational.
- ConfirmDialog adds capabilities such as control, control, and disables shortcuts.
- Toast Add top-right, info/warning, action, dismiss, etc., for a set of food tips and risk tips.

### 12.6 Internationalization and Test Marking

- English, Chinese and Chinese for free, tasks, status, errors, forms, History, scale, and keeping the awakening case.
- `IntlProvider` Synchronizes with locale sape.
- ♪ I'm so sorry, I'm so sorry, I'm sorry, I'm sorry, I'm sorry, I'm sorry, I'm sorry, I'm sorry, I'm sorry, but I'm sorry, but I'm sorry. Off-Peak Page/E2E Positioning marker.

## 13. Keep Awake Final Semantic

Early realization of an "active task count > 0 " switch-opened blocker; MR Final submission to global switch:

```text
AppSettings.keepAwakeWhileRunning
          │
          ├─ false ─► stop powerSaveBlocker
          └─ true  ─► start("prevent-app-suspension") immediately
                       (Regardless of whether there are currently running idle tasks)
```

- Default false.
- General Settings, Automations Banner, created/edited page see the same setting.
- Synchronize immediately when starting and setting updates `powerSaveBlocker`.
- Scheduler still reports active count, but prime count callback is no longer decided.
- Only application/systems can be prevented from sleeping automatically due to idleness, or from coverings or active user sleep.

## 14. Desktop / Web / Mobile Remote Boundary

- `IOffPeakTaskService` Joined with common accessor and remote service client for the purpose of unifying the service contract, does not represent the opening of the product to the mobile remote.
- Cell phone. `/remote` Hiding Automations; Old hit route will return chat.
- Disktop remote workspace hides idle task and sidebar groups.
- Creates a project owner only for locally opened workspaces.
- No independent remote added Agent runtime, local host, SSH/WSL/Docker session.
- No changes to the business responsibilities of relay, no changes to the business responsibilities of replay task/queue/snapshot Status In relay/main.
- Send desktop clearly to use `desktop-continuous`; I didn't go around the phone. `web-remote-replayable` The restoration of the border.

## 15. Test coverage and current authentication status

### 15.1 New/extension automation testing

| Layer                          | Overwrite                                                                                                              |
| ------------------------------ | ---------------------------------------------------------------------------------------------------------------------- |
| adapter retry                  | Category 429/3105/3102, Retry-After, generate/stream Border is separated from normal provider                          |
| Repo                           | 16 Class watch, status guard, claim, recovery, continuation, History, settle outbox                                    |
| Service                        | Category 10 Creation, suspension/continuation, synchronization, renewal, cancellation/cancellation and error diversion |
| Server client/mock             | 7 Class interface resolution, envelope, nulla position, avilbility, status thrust, error code                          |
| Runtime model                  | 5 Class Double Certificates, Provider Structure, User Model Selection, Multiprovider Back                              |
| Client config/gray             | 5 Class Configuration Switches, Allowed Moders, Avalability fail-closed/refresh                                        |
| End-to-end service integration | 3 class take ready dispatch/Keep running the ring.                                                                     |
| Scheduler settlement           | Category 3 success/permanent/transient And retreat.                                                                    |
| UI                             | Project options, store-sync, history map, toast, remote mobile hidden                                                  |
| WDIO                           | Create/manage streams, amount of aviality pre-gate Two specs.                                                          |

### 15.2 Conversation catalog

- `docs/conversation-session-case-catalog.md` Increase OP01–OP09.
- Overwrite Matrix Registration off-peak scenes and borders.
- GUI It's... OPF/OPA/OPR/OPB Still marked planned.
- OPP Examples have been written, but the matrix is still recorded as being implemented in the environment to be targeted.
- - Yes, service mechanism. OP02/OP04/OP07 There's coverage.

### 15.3 Unreadable test conclusions

- E2E The UI management and service door controls are not equivalent to the actual low-peak movement on the line, the real meal package bill, and the natural expiration of three hours.
- mock upstream proxy model using user-specific Coding Plan Key, you can't prove it on the line. idle-plan The billing chain.
- There's no production connection. UI/Notifier exists and is not equal to end-to-end availability.
- Of coverage matrix pending/planned Item is still to be verified and should not be fully covered in the MR description.

## 16. CI, development environment and document changes

### 16.1 GitLab CI

- WorkFlow Accept API Pipeline source, avoid API The trigger is directly filtered by top-level rules.
- manual conversation E2E, legacy manifest, sandbox upload/preload synchronise the source condition of the job API.
- This is part of the test/publishing trigger adjustment, and Off-Peak The logic of the field is not directly linked.

### 16.2 mise development catalogue segregation

- `mise run dev` Increase `PIXCODE_DATA_BASE_DIR={{env.HOME}}/.pixcode-dev-home`.
- Develop state desktop data and default `~/.pixcode` Production data are segregated.
- The document is synchronized with root built script test.
- `pnpm dev:desktop:test` The semantics used in this post are not changed to the same entry.
- Owuth custom scheme `pixcode://` There is still a possibility of competition with the installed official version, which is an unsolved system registration boundary that is isolated from the data deir.

### 16.3 Documents

- `spec.md` Product syntax, status machine, provider, UI and History.
- `decisions.md`: D22–D39 And so, the design trade-offs and evolutions.
- `tech-design.md` Data, processes, interfaces and time series design.
- `implementation-notes.md`: final key document maps, model restoration and linkage description.
- `glossary.md`: Terminology and state mapping.
- `table-design.html`: tabular implementation audit, risk and life cycle reporting.
- conversation catalog/coverage Matrix: Test registration.
- scheduled-tasks Main View Document: Clarifys the boundaries of two categories of Automations.

Original MR Head `tech-design.md`,`glossary.md` and ADR Early paragraphs used to be "planned/not achieved", register/per-task GET,3001, D36 The static limit and the approval to cut the historical syntax. 2026-07-22 follow-up Document fixation has put Tech design/glossary/spec Align the current code and in `decisions.md` Top clear. ADR Superssession rules; Approving the program is still marked as an unrealized capability, instead of rewriting it as completed.

## 17. MR Alternative or Repeatedly Amended Options

| Theme                         | Intermediate                                             | MR Head Final                                                                    |
| ----------------------------- | -------------------------------------------------------- | -------------------------------------------------------------------------------- |
| Amount Prejudice              | D36 `limit.max_tasks/sliding_window` + Local createdAt   | D39 server availability snapshot + POST Final authority                          |
| Keep Awake                    | Switch and active count > 0                              | Global Switch Opens by Blocker                                                   |
| Session Model                 | The first creation may fall to the first sort of program | workspace default → lastUsed current, keep complete provider/model               |
| Temporary provider life cycle | Queued message string post-restoration risk              | ready/queue Before recovery and cleanup                                          |
| ticket expired code           | Early 3001                                               | 3102 Official code, 3001 compatibility                                           |
| UI                            | Multiple Figma Alignment                                 | Create coposer, two columns of cards, History, edge and locking-out constriction |
| Number of interfaces          | Four interfaces.                                         | Four ticket JSON Interface + a messages endpoint                                 |
| Immediate implementation      | Early programme retention                                | v1 Delete Immediate Execute Entry                                                |

## 18. Known gaps, risks and technical liabilities

### 18.1 Functional gaps

1. `awaiting_approval` No access to the production chain from the angent mission event.
2. The instructions for post-authorization users program and "continue to use your own package quota" were not met.
3. ~UI and Runtime's Coding Plan Support matrix is inconsistent. ~ Already D40 Unifiedly as self-reserved snapshot, overwrite PixCode Personally, individually and individually.
4. Not provided by History ticket/Audits at the step level.

### 18.2 Coherence and recovery risks

1. POST ticket success, SQLite insert failure will create a service ticket.
2. Delete will lose the outbox retry basis after physical rowing after the settle network 5xx has failed.
3. Sync `not_found` Do not automatically retake; Continue will take it back.
4. Take picket if you don't want to return directly active/expired/settled/not_found, it is still possible to create queued but unmoveable task; Only part of the expired path is self-depleted.
5. More host start sync loop, repeat status/settle Request.
6. `next_poll_at` Not a task-by-task scheduler, just a snapshot; Share timer may be more crude than field syntax.
7. UI `running` Earlier than the messages are really accurate, the state of the waiting period is inaccurate.
8. Ask row to save only the current ticket, which cannot be audited locally after a change of ticketing.

### 18.3 Residual semantic drift and modified document obligations

1. The source code part comment still says "status polling triggerserver program"; The current service-end fact is self-timer promote, client pouring just observation.
2. Shared type comment writing permission default `default`, UI actual default `build`(Code annotated obligation still exists).
3. ~~tech design/glossary : changed from 2026-07-22 to a code fact snapshot.
4. 3001 Save only as adapter compatibility and history ADR; The current document harmonizes the declaration 3102 to the official code.
5. D36 The static level is only in history. ADR, has been clearly D39 supersede; Current spec/tech/glossary Only put avialbility + POST 3103 as status quo.

## 19. Recommended consolidated acceptance and inspection list

- [ ] Product confirmation: `awaiting_approval` Ben MR has to be done or downgraded to follow-up capability.
- [ ] If you have to finish, fill in the mission event approve/reject end-to-state machine and quota hint for provider switch.
- [x] Team Plan Include support matrix and reuse existing runtime-key helper; account-plan Personally, Team and rejection already has matrix tests.
- [ ] Use real in the target environment. PixCode @taim_tweet: #Taim #Taim #Taiam #Taiman #Taiman #Taiam #Taiam #Taiam #Taiman #Taiman #Taiam #Taiman #Taiam #Taiam #Taiam #Taiman #Taiman #Taiman #Taiman #Taiam #Taiman #Settle pic.
- [ ] Evaluate the compensation strategy for Lonely Ticket and Delete toss outbox.
- [ ] Yes. `not_found` Harmonized with accident retake/fail Rules.
- [ ] Determines whether to accept more host repeat sync, or add single owner.
- [x] Update old document header, interface/barrel/3001-3102/approval presentation; The default Shared code comment is a separate code obligation.
- [ ] Execute Pending in Target Environment WDIO/Real-service coordination, validation of avalibility, ready, 429, 3102, settle.
- [ ] Confirmed, CI API When you're ready, source relax and mise. data-dir The isolation should indeed be joined with the MR.

## 20. Submission of full evolution tables

This table is used to explain why the programme within MR is either old or replaced by a subsequent submission; The final act is still based on MR Head code.

|   # | Commit       | Date       | Theme                                                                                                                                                                   |
| --: | ------------ | ---------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
|   1 | `d8ed02147a` | 2026-07-15 | docs(off-peak-task: Design drawback D22-D31— 4 interface compacts/long waiting strategy/Automations paradigm fixes/ grey switch                                         |
|   2 | `ffe085c903` | 2026-07-15 | docs(off-peak-task: Amend the old section of the field model - Alignment D28-D30 Deciding.                                                                              |
|   3 | `6070fe0ee2` | 2026-07-15 | feat(off-peak: Shared field type paired with dispatch message (in%2)MR1 )                                                                                               |
|   4 | `d5f9f3ce7d` | 2026-07-15 | feat(off-peak: off_peak_tasks storage and OffPeakTaskRepo status guard (MR1 (ii)                                                                                        |
|   5 | `7fc49a1c17` | 2026-07-15 | chore: merge origin/main into feat/automations_v2                                                                                                                       |
|   6 | `9f57eb9a88` | 2026-07-15 | docs(off-peak-task: § 11 Six pre-construction spike conclusions filed (2026-07-15 all completed)                                                                        |
|   7 | `bdaa94be53` | 2026-07-15 | docs(off-peak-task): D32/D33 Set the case -- cut it off and execute it immediately + per-turn Injection + Single delivery                                               |
|   8 | `ba1d737838` | 2026-07-15 | feat(off-peak: Schedule links - Scheduler tick recognize send-off + main route + host OffPeakRun (process 2)                                                            |
|   9 | `5e5cf11c60` | 2026-07-15 | docs(off-peak-task): E2E Case catalog OP Group Register + Overwrite Matrix Clip-Cipsing                                                                                 |
|  10 | `de39441e30` | 2026-07-15 | feat(off-peak: repo continue running back/ external primary key/ non-final list +3001 stabilization error mark (one of 3 processes)                                     |
|  11 | `324a1cb27f` | 2026-07-15 | feat(off-peak: service-end four interface client + mock gateway within process (process 3 bis)                                                                          |
|  12 | `6d133cb8ef` | 2026-07-15 | feat(off-peak): offPeakTaskService Organization - create pick-up/cancellation/Pause-Continue/Synchronization of queries/cancellations outbox/3001 Rerun (process 3 ter) |
|  13 | `8c64637d51` | 2026-07-15 | feat(off-peak: Queued retesting agreement for suitable layers — 429/3105 Exemption from unlimited detection budget + 3001 running mark (process 3 quater)               |
|  14 | `42a3842a79` | 2026-07-15 | feat(off-peak): per-turn runtimeModel Injection - idle plan Zero per diem (process 3 quinquies)D33 Landing)                                                             |
|  15 | `8b5cc76028` | 2026-07-15 | feat(off-peak): client/configs Greyscale Configuration Access -getOffPeakClientConfig + Effective opening of the case (process 3 sexies)D31)                            |
|  16 | `86de3d93c9` | 2026-07-15 | feat(off-peak: host run-time assembly-mock gateway/ double voucher/per-turn Release/3001 Re-run closed loop (process 3 septies, closing)                                |
|  17 | `b28f8bf883` | 2026-07-15 | feat(off-peak: IOFPeakTaskService Specialized Service Channel -render RPC Access surface (one of the 4 processes)                                                       |
|  18 | `3c998f3d39` | 2026-07-15 | feat(off-peak: Automations Main View UI — Three Tab/Create form/list card/ greyscale door control (process 4 bis)                                                       |
|  19 | `8d21d75de4` | 2026-07-15 | feat(off-peak): keep-awake powerSaveBlocker– Stopping idle hibernation during execution (process 4 ter)D4/D30-3)                                                        |
|  20 | `2efe656380` | 2026-07-15 | feat(off-peak): System Notification - Completed/ Failed/ Verified Three Varant (one of the 5 processes, D10/D30-5)                                                      |
|  21 | `1c3316e264` | 2026-07-15 | test(off-peak): mock gateway fixed response mode + end-to-end integration test (process 5 bis)                                                                          |
|  22 | `f896aba939` | 2026-07-15 | docs(off-peak-task: Statement of achievement - full-chain map + key file map + billing border pedal pit + local demonstration                                           |
|  23 | `feabfd94fb` | 2026-07-15 | feat(off-peak: Sidebar Group System Group Idle-time "I don't know what I'm talking about. D28/D30-5)                                                                    |
|  24 | `2aa9a953d1` | 2026-07-15 | test(off-peak): WDIO Create/Manage E2E +mock gateway E2E Wiring (process 5 ter)                                                                                         |
|  25 | `250f4e63f9` | 2026-07-15 | Merge remote-tracking branch 'origin/main' into feat/off-peak-task                                                                                                      |
|  26 | `83d85fda4f` | 2026-07-15 | test(off-peak): Fix e2eBeforesessionSetup Monometric — Complement startOffPeakMockIfNeeded stub                                                                         |
|  27 | `d64f9d8b77` | 2026-07-15 | fix(off-peak: freetime task tab leaking timed task UI - empty status/ Create/ Template area through dialogue                                                            |
|  28 | `d3027d8344` | 2026-07-15 | feat(off-peak New task time task entry - Guide banner + template card (Figma 4798-2126, spec §5 Second entrance)                                                        |
|  29 | `dc45ef2d4c` | 2026-07-16 | feat(off-peak: Create Form Alignment Figma 4827-1398 -composer model rewrite                                                                                            |
|  30 | `bfdf4a07b4` | 2026-07-16 | feat(off-peak: Task List Alignment Figma 4866-1735 - 2-Little Card Grid + Keep Wake Bandits                                                                             |
|  31 | `06649d7d01` | 2026-07-16 | feat(off-peak: List state alignment Figma 4866-2175 --paused display #NPaused+ Pause/Continue Message Hint                                                              |
|  32 | `918db40823` | 2026-07-16 | feat(off-peak-task: Completion thoughtLevel Logo slot field - Alignment with automation (D34)                                                                           |
|  33 | `effe6f52cf` | 2026-07-16 | fix(off-peak-task: New task import/ reasoning slot default alignment Figma... agent-browser Test Amendment                                                              |
|  34 | `cc30501301` | 2026-07-16 | fix(off-peak): repair ticket execution lifecycle                                                                                                                        |
|  35 | `b5a8101a06` | 2026-07-16 | fix(dev): isolate mise dev data from production                                                                                                                         |
|  36 | `fdb628112e` | 2026-07-16 | fix(off-peak-task: Card status/editing page action aligned Figma - Multistate reality correction                                                                        |
|  37 | `c72b97760c` | 2026-07-16 | feat(off-peak-task: Marginalized frame-to-frame Figma - Drop the draft/History table/ permission to drop down/full access hint/ceiling ash ()D35)                       |
|  38 | `06ecb87dbb` | 2026-07-16 | feat(off-peak-task): Non-coding plan lockdown - determined by the current-time registration form (D35 Plank)                                                            |
|  39 | `c99978f9c4` | 2026-07-16 | docs(off-peak): mark reactive quota grey-out as transitional                                                                                                            |
|  40 | `882fc6c3f2` | 2026-07-17 | docs(off-peak-task: Record service-end contract real source + calibration of magnitude + reach ceiling ash target form ()D36)                                           |
|  41 | `80e8d13ee0` | 2026-07-17 | docs(off-peak-task): D36 Closure - confirmation limit.{max_tasks, drafting_window} Field name +Sliding_window unit seconds                                              |
|  42 | `3ede57ca8e` | 2026-07-17 | feat(off-peak-task): D36 Achieved - Configure Preset Ash + 3103 Round                                                                                                   |
|  43 | `eac5bb9e24` | 2026-07-17 | test(off-peak-task): D36 Reaching the ceiling pre-emptive Ash E2E +widio mock hook                                                                                      |
|  44 | `7e7a52ebf6` | 2026-07-17 | chore(off-peak-task): startOffPeakE2EMock Injection PIXCODE_OFFPEAK_MOCK_LIMIT                                                                                          |
|  45 | `f290620194` | 2026-07-20 | merge: origin/main into feat/off-peak-task                                                                                                                              |
|  46 | `90a0a8bcc6` | 2026-07-20 | fix(build): repair merged development blockers                                                                                                                          |
|  47 | `03e9661b15` | 2026-07-20 | docs(automations): align idle-time figma behavior                                                                                                                       |
|  48 | `0c0ad960d5` | 2026-07-20 | feat(automations): align idle-time task UX and boundaries                                                                                                               |
|  49 | `c01f70de34` | 2026-07-20 | Merge remote-tracking branch 'origin/main' into feat/off-peak-task                                                                                                      |
|  50 | `2a4cc85a43` | 2026-07-20 | docs(off-peak): add table design and lifecycle report                                                                                                                   |
|  51 | `fdf46ee9ed` | 2026-07-20 | docs(off-peak): expand architecture walkthrough                                                                                                                         |
|  52 | `c3a9e2ad92` | 2026-07-20 | Merge remote-tracking branch 'origin/main' into feat/off-peak-task                                                                                                      |
|  53 | `7f15dbd8cb` | 2026-07-20 | test(automations): align mobile remote visibility                                                                                                                       |
|  54 | `9e88d54923` | 2026-07-21 | ci: allow API-triggered pipelines for manual test builds                                                                                                                |
|  55 | `b636776a27` | 2026-07-21 | fix(off-peak): preserve CLI turn model lifecycle                                                                                                                        |
|  56 | `74ed7a5d9b` | 2026-07-21 | fix(off-peak): keep quota retries available                                                                                                                             |
|  57 | `7f00a7ece3` | 2026-07-21 | fix(off-peak): inherit workspace model for run sessions                                                                                                                 |
|  58 | `436f3d956a` | 2026-07-21 | feat(off-peak): use server quota availability                                                                                                                           |
|  59 | `e50f08b78e` | 2026-07-21 | fix(off-peak): prevent stalled task dispatches                                                                                                                          |
|  60 | `cc3980d2a1` | 2026-07-21 | feat(desktop): make keep-awake a global settings switch                                                                                                                 |

## 21. List of 115 documents for change

Status:`A`= New. `M`= Modified. Line numbers taken from MR diff; Every changed path of this table happens to happen once.

|   # | Status |       Lines | Documentation                                                                                      | Specific changes                                                                                                                                                                                |
| --: | :----: | ----------: | -------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
|   1 |   M    |       +4/-2 | `.gitlab/ci/00-workflow.yml`                                                                       | Top floor workflow release API When you're done, when you're done, you're done, when you're done. API The trigger is filtered at the creation stage.                                            |
|   2 |   M    |       +2/-2 | `.gitlab/ci/20-test.yml`                                                                           | Synchronize rules for testing job API source, overwrite manual conversion E2E Wait for the entrance.                                                                                            |
|   3 |   M    |       +1/-1 | `.gitlab/ci/30-build.yml`                                                                          | Additional source condition for build phase API Trigger.                                                                                                                                        |
|   4 |   M    |       +3/-3 | `.gitlab/ci/50-release.yml`                                                                        | release/sandbox Related Manual Job Release API source.                                                                                                                                          |
|   5 |   A    |      +62/-0 | `apps/pixcode-cli/packages/adapters/src/model/offpeak-retry.ts`                                    | Add new free time provider dedicated failure classification: 429/3105 queued, 3102/legal 3001 instrument invalid mark, Retry-After Crack.                                                       |
|   6 |   M    |      +40/-4 | `apps/pixcode-cli/packages/adapters/src/model/runner-generate.ts`                                  | generate runner access Off-Peak Decision-making; Capacity waits for normal retry Butcht and supports abort.                                                                                     |
|   7 |   M    |      +75/-5 | `apps/pixcode-cli/packages/adapters/src/model/runner-stream.ts`                                    | stream runner connects to the same type of retry, but replays only if you have not crossed the visible output boundary.                                                                         |
|   8 |   A    |     +296/-0 | `apps/pixcode-cli/packages/adapters/tests/offpeak-retry.test.ts`                                   | Overwrite Off-Peak Special purpose generate/stream Try again, Retry-After, business code and general provider segregation.                                                                      |
|   9 |   M    |     +45/-15 | `apps/pixcode-cli/packages/bootstrap/src/app/model-catalog-overlay.ts`                             | Split runtime overlay into workspace and turn layers to support single-wheel installation, clean-up and registry refreshing.                                                                    |
|  10 |   M    |      +19/-8 | `apps/pixcode-cli/packages/bootstrap/src/app/session-facade.ts`                                    | The session facade adds a turn runtime model life cycle and restores the user model at the end of the turn.                                                                                     |
|  11 |   M    |      +14/-1 | `apps/pixcode-cli/packages/bootstrap/src/app/types.ts`                                             | Extended ModeCatalog overlay/session Type, expression turn-scoped overlay.                                                                                                                      |
|  12 |   M    |     +51/-12 | `apps/pixcode-cli/packages/bootstrap/src/pixcode-protocol-v4/commands/handlers/session-flow.ts`    | Session creates/restores flow-processing visual user model and turn overlay cleanup order.                                                                                                      |
|  13 |   M    |      +18/-0 | `apps/pixcode-cli/packages/bootstrap/src/pixcode-protocol-v4/commands/prompt-turn.ts`              | programpt turn receive and install turnRuntimeModel, records the previous model for final recovery.                                                                                             |
|  14 |   M    |      +10/-0 | `apps/pixcode-cli/packages/bootstrap/src/pixcode-protocol-v4/commands/types.ts`                    | Add context type to command turn runtime model/Restore information.                                                                                                                             |
|  15 |   M    |       +3/-0 | `apps/pixcode-cli/packages/bootstrap/src/pixcode-protocol-v4/product-projection.ts`                | Take it. Off-Peak Queued projection to recover rate-limit fault.                                                                                                                                |
|  16 |   M    |      +61/-0 | `apps/pixcode-cli/packages/bootstrap/src/pixcode-protocol/v4-bridge.ts`                            | The old bridge is passing through. turnRuntimeModel, keep v4 native/bridge The two commands follow the same path.                                                                               |
|  17 |   M    |      +53/-3 | `apps/pixcode-cli/packages/bootstrap/src/pixcode-protocol/workspace-model-catalog.ts`              | Keep turn overplay when workingspace datalog hot updates and handles the safe exit of the removed original model.                                                                               |
|  18 |   M    |      +69/-0 | `apps/pixcode-cli/packages/bootstrap/tests/model-catalog-overlay.test.ts`                          | Authentication workspace/turn Double-layer overlay for consolidation, replacement and clean-up.                                                                                                 |
|  19 |   A    |     +131/-0 | `apps/pixcode-cli/packages/bootstrap/tests/offpeak-turn-model-overlay.test.ts`                     | Validation of single-wheeled providers, pre-final recovery, and queued user messages without a temporary provider.                                                                              |
|  20 |   M    |      +69/-0 | `apps/pixcode-cli/packages/bootstrap/tests/v4-native-commands.test.ts`                             | Overwrite native v4 sendText It's... turnRuntimeModel Parameters and busy reject borders.                                                                                                       |
|  21 |   M    |      +53/-0 | `apps/pixcode-cli/packages/bootstrap/tests/pixcode-protocol.test.ts`                               | Provisional models covering the Bridge Agreement are passed and restored.                                                                                                                       |
|  22 |   M    |       +2/-0 | `apps/pixcode-cli/packages/contracts/src/model/index.ts`                                           | Increase in model contracts Off-Peak queued retry reason.                                                                                                                                       |
|  23 |   M    |      +30/-0 | `docs/conversation-session-case-catalog.md`                                                        | Registration OP01–OP09 Time session life cycle, running, recovery and provider border case.                                                                                                     |
|  24 |   M    |       +6/-1 | `docs/development-mise-runtime.md`                                                                 | Records mise dev using an independent data catalogue and boundaries with other development portals/OAuth scheme.                                                                                |
|  25 |   M    |     +277/-4 | `docs/off-peak-task/decisions.md`                                                                  | Cumulative D22–D39 Design decision-making, including interfaces, two-axis state, per-turn Provider, UI, Line and History Evolution.                                                             |
|  26 |   M    |      +14/-2 | `docs/off-peak-task/glossary.md`                                                                   | Former MR Head Supplement ticket/task/session (a) To maintain the discussion header with the status term; 2026-07-22 follow-up Rewritten as currently achieved glossary.                        |
|  27 |   A    |      +87/-0 | `docs/off-peak-task/implementation-notes.md`                                                       | Add final realization maps, distribution links, user model selection, recovery timing, billing and local presentation.                                                                          |
|  28 |   M    |     +92/-54 | `docs/off-peak-task/spec.md`                                                                       | Update complete product specifications: creation, state, provider, permission, UI, History, greyscale and marginal behavior.                                                                    |
|  29 |   A    |    +3083/-0 | `docs/off-peak-task/table-design.html`                                                             | Add a new 3,083 line visualized life cycle/form audit, containing a list of current facts, programme evolution and risks.                                                                       |
|  30 |   M    |   +327/-128 | `docs/off-peak-task/tech-design.md`                                                                | The original MR Head extended design but mixed with the semantic of the planning period; 2026-07-22 follow-up Final interfaces are aligned, level, Provider And the border with the permission. |
|  31 |   M    |      +23/-0 | `docs/testing/conversation-session-e2e-coverage-matrix.md`                                         | Increase Off-Peak Case Overwrite matrix, distinguishing between overwhelmed, programmed and pending expression.                                                                                 |
|  32 |   M    |       +9/-4 | `docs/ui/scheduled-tasks-main-view.md`                                                             | Speculed with Idle-time Ask for co-existence and boundaries in the Automations main view.                                                                                                       |
|  33 |   M    |       +2/-1 | `mise.toml`                                                                                        | Injection of mise dev PIXCODE_DATA_BASE_DIR=~/.pixcode-dev-home Isolate official data.                                                                                                          |
|  34 |   M    |       +5/-0 | `packages/client/src/remoteServiceAccess.ts`                                                       | Remote service accessor exposed IOffPeakTaskService contract; Not equal to mobile remote opening product.                                                                                       |
|  35 |   M    |     +381/-0 | `packages/desktop/src/host/index.ts`                                                               | Achieve host side Off-Peak Runtime assembly, double voucher, user model resolution, first session creation, running distribution, final subscription and 3102 closed loop.                      |
|  36 |   M    |      +62/-0 | `packages/desktop/src/main/desktopCronScheduler.ts`                                                | In the middle of the main dispatch bridge. OffPeakRun/Result, Scheduler wake and active count messages.                                                                                         |
|  37 |   M    |      +28/-0 | `packages/desktop/src/main/desktopHostProcess.ts`                                                  | Post process add Off-Peak Sending results and awakening echoes.                                                                                                                                 |
|  38 |   M    |      +44/-0 | `packages/desktop/src/main/index.ts`                                                               | Combination scheduler/host Off-Peak Route, and setting management by global powerSaveBlocker.                                                                                                   |
|  39 |   M    |     +113/-1 | `packages/desktop/src/scheduler/index.ts`                                                          | Scheduler plus 20 seconds to receive the distribution, start recovery, in-flight Gather, transion backoff and result settlement.                                                                |
|  40 |   A    |      +85/-0 | `packages/desktop/src/scheduler/offPeakDispatchSettlement.ts`                                      | Add a new distribution result classifier: Success markRunning I am not sure if I am going to be able to do this, but I am not going to be able to do it.                                        |
|  41 |   M    |      +31/-0 | `packages/desktop/src/scheduler/schedulerProtocol.ts`                                              | Add a new scheduler with a Main wake/active-count Type of agreement.                                                                                                                            |
|  42 |   M    |       +2/-0 | `packages/desktop/test/e2e/helpers/e2e-before-session.ts`                                          | E2E Enable Access. Off-Peak mock environment readiness.                                                                                                                                         |
|  43 |   A    |     +182/-0 | `packages/desktop/test/e2e/automations/off-peak/off-peak-create-manage.test.ts`                    | Add WDIO Create, edit, suspend, continue, delete and list management processes.                                                                                                                 |
|  44 |   A    |     +120/-0 | `packages/desktop/test/e2e/automations/off-peak/off-peak-limit-pre-gate.test.ts`                   | Add availability/Preserve door control. E2E; Document names continue to follow the early limit synonym.                                                                                         |
|  45 |   M    |       +4/-0 | `packages/desktop/test/e2eBeforeSessionSetup.test.ts`                                              | Starts a new mock to add a hook to the stub, and starts a single helper to stabilize.                                                                                                           |
|  46 |   A    |      +99/-0 | `packages/desktop/test/offPeakDispatchSettlement.test.ts`                                          | Overwrite scheduler distribution success/permanent/transient Settlement and retreat.                                                                                                            |
|  47 |   M    |      +13/-0 | `packages/desktop/test/root-build-scripts.test.ts`                                                 | Confirms that mise dev data directories are isolated configurations to protect root build scripts.                                                                                              |
|  48 |   M    |     +51/-19 | `packages/desktop/wdio.conf.ts`                                                                    | Press Off-Peak Spec autoinjecting mock env, ready/TTL/poll/availability Parameters and clean up.                                                                                                |
|  49 |   M    |       +3/-0 | `packages/services/src/accessor.ts`                                                                | Service accesser adds IOffPeakTaskService.                                                                                                                                                      |
|  50 |   M    |      +52/-0 | `packages/services/src/coding-plan-subscription/account-providerCodingPlanSubscriptionProvider.ts` | Parsing from clint configs Off-Peak enable/allowed_models and provide information on the status of the plan.                                                                                    |
|  51 |   M    |       +3/-0 | `packages/services/src/coding-plan-subscription/codingPlanSubscription.ts`                         | Increased number of contracts in areas of subscription Off-Peak clint config readable.                                                                                                          |
|  52 |   M    |       +1/-0 | `packages/services/src/coding-plan-subscription/codingPlanSubscriptionService.ts`                  | Service forwarding program Off-Peak client config.                                                                                                                                              |
|  53 |   M    |       +3/-0 | `packages/services/src/index.ts`                                                                   | Open Export Off-Peak service/repo/runtime/server clint, etc.                                                                                                                                    |
|  54 |   M    |      +72/-0 | `packages/services/src/node.ts`                                                                    | Node service packagings are fitted with Repo, server core, origin resolver, synchronous echo and IOFPeakTaskService.                                                                            |
|  55 |   A    |     +475/-0 | `packages/services/src/session/offPeakMockGateway.ts`                                              | Add Full Process ticket/messages mock gateway, support state propulsion, failure injection, offline response and real upstream agent.                                                           |
|  56 |   A    |     +234/-0 | `packages/services/src/session/offPeakRuntimeModel.ts`                                             | Adds a new permanent error type, user-based model resolution, two-document resolution, single-wheel built-in provider and mock origin.                                                          |
|  57 |   A    |     +251/-0 | `packages/services/src/session/offPeakServerClient.ts`                                             | Add availability/take/status/settle HTTP Client, Zod Tolerance Analysis, Double Secrecy, Overtime and Type Business Errors.                                                                     |
|  58 |   A    |      +44/-0 | `packages/services/src/session/offPeakTask.ts`                                                     | IOFPeakTaskService RPC Contract, editorial parameters and service provider.                                                                                                                     |
|  59 |   A    |     +727/-0 | `packages/services/src/session/offPeakTaskRepo.ts`                                                 | Adds off_peak_tasks SQLite schema, migration, query, condition conversion, service claim, recovery, running and settle outbox.                                                                  |
|  60 |   A    |     +453/-0 | `packages/services/src/session/offPeakTaskService.ts`                                              | Add the picker back library, CRUD, suspension/continuation, ticket batch synchronization, retrieval, scheduler making and write-off organization.                                               |
|  61 |   M    |      +11/-0 | `packages/services/src/session/pixcodeTaskService.ts`                                              | sendText Options for requesting support turnRuntimeModel.                                                                                                                                       |
|  62 |   M    |       +2/-0 | `packages/services/src/pixcode-agent/pixcodeAgent.ts`                                              | Agent Sends a temporary runtime mode for interface type.                                                                                                                                        |
|  63 |   M    |       +5/-0 | `packages/services/src/pixcode-agent/pixcodeAgentService.ts`                                       | Agent Service continues to pass through. turnRuntimeModel To protocol level.                                                                                                                    |
|  64 |   M    |      +12/-2 | `packages/services/src/pixcode-agent/pixcodeTaskServiceAdapter.ts`                                 | task adapter inserts temporary models session/sendText, and keep old calls compatible.                                                                                                          |
|  65 |   A    |     +115/-0 | `packages/services/test/offPeakClientConfig.test.ts`                                               | Covers the greyscale available, programmed Models, planned status and configuration of the missing boundary.                                                                                    |
|  66 |   A    |     +173/-0 | `packages/services/test/offPeakE2eIntegration.test.ts`                                             | Check service-level closed loops with mocks, ready, news access, terminal/renewal.                                                                                                              |
|  67 |   A    |     +101/-0 | `packages/services/test/offPeakRuntimeModel.test.ts`                                               | Overwrites the loss of vouchers, programr configuration, header and multiple provider user model selection.                                                                                     |
|  68 |   A    |     +259/-0 | `packages/services/test/offPeakServerClient.test.ts`                                               | The resolution, envelope, nulla, timeout/ error and avilbility constraints that cover five classes of server inaction.                                                                          |
|  69 |   A    |     +487/-0 | `packages/services/test/offPeakTaskRepo.test.ts`                                                   | System overwhelm schema, CRUD The blogger says that he is not the only one who is not the only one in the world who is not the only one in the world who is not the only one.                   |
|  70 |   A    |     +301/-0 | `packages/services/test/offPeakTaskService.test.ts`                                                | Overwrite create/cancel/pause/continue/sync/retake/settle With the service-end abnormal branch.                                                                                                 |
|  71 |   M    |       +2/-0 | `packages/services/test/pixcodeAgentService.providerRegistry.test.ts`                              | Adjusts the processr test to accommodate temporary runtime mode transmissibility.                                                                                                               |
|  72 |   M    |      +20/-0 | `packages/services/test/pixcodeLegacyTaskCompatTaskIndex.test.ts`                                  | Make sure that the addition of off_peak_tasks does not undermine the compatibility of legacy task index compatibility and initialization.                                                       |
|  73 |   M    |       +8/-0 | `packages/shared/src/channels.ts`                                                                  | Add Off-Peak Service channel and cross-process message name.                                                                                                                                    |
|  74 |   M    |      +14/-0 | `packages/shared/src/coding-plan-subscription.ts`                                                  | Increase Off-Peak client config/allowed Mode share type.                                                                                                                                        |
|  75 |   M    |       +1/-0 | `packages/shared/src/index.ts`                                                                     | Export from shared barrel off-peak-types.                                                                                                                                                       |
|  76 |   A    |     +118/-0 | `packages/shared/src/off-peak-types.ts`                                                            | Adds a new client seven-state, constant, avilability, task entity and creation parameter.                                                                                                       |
|  77 |   M    |       +2/-0 | `packages/shared/src/protocol.ts`                                                                  | Platform/service agreement registration Off-Peak Relevant type.                                                                                                                                 |
|  78 |   M    |      +12/-0 | `packages/shared/src/test-ids.ts`                                                                  | Create, list, form and limit controls when adding free time E2E test id.                                                                                                                        |
|  79 |   M    |      +38/-0 | `packages/shared/src/validation.ts`                                                                | For OffPeakRun, Resault, wake and sendText Temporary models add schema when running.                                                                                                            |
|  80 |   M    |       +2/-0 | `packages/shared/src/validationAppSettings.ts`                                                     | AppSettings Schema Increase keepAwakeWhileRunning, default false.                                                                                                                               |
|  81 |   M    |       +4/-0 | `packages/shared/src/pixcode-protocol-v4/command.ts`                                               | v4 sendText Add turnRuntimeModel field.                                                                                                                                                         |
|  82 |   M    |       +2/-0 | `packages/shared/src/pixcode-protocol/index.ts`                                                    | The protocol's public entrance exports a new runtime model structure.                                                                                                                           |
|  83 |   M    |      +17/-0 | `packages/shared/test/pixcodeProtocol.test.ts`                                                     | Validation protocol turnRuntimeModel And rejecting illegal forms.                                                                                                                               |
|  84 |   M    |       +8/-0 | `packages/ui/src/App.tsx`                                                                          | Apply Root Mount Off-Peak System Notification Hook.                                                                                                                                             |
|  85 |   M    |     +26/-20 | `packages/ui/src/ConfirmDialog.tsx`                                                                | Expand confirmation box compact/destructive/Turns off control and shortcut behavior.                                                                                                            |
|  86 |   M    |      +15/-0 | `packages/ui/src/SettingsPage.tsx`                                                                 | General Settings Increase Global keep-awake switch.                                                                                                                                             |
|  87 |   M    |     +56/-36 | `packages/ui/src/WorkspaceSidebar.tsx`                                                             | Desktop Grouped Sidebar Access Idle-time task system group and process session/Automations Navigation.                                                                                          |
|  88 |   M    |      +20/-7 | `packages/ui/src/app-shell/WorkspaceShellLayout.tsx`                                               | Based on desktop/local/remote Layout boundary determination Off-Peak sidebar data and display.                                                                                                  |
|  89 |   M    |      +68/-4 | `packages/ui/src/components/ui/toast.tsx`                                                          | Toast Add position, info/warning And it's a long-term capability.                                                                                                                               |
|  90 |   A    |      +43/-0 | `packages/ui/src/hooks/useAutomationProjectOptions.ts`                                             | Harmonize the filter currently available local workspaces for scheduled/off-peak The form is reused.                                                                                            |
|  91 |   A    |      +96/-0 | `packages/ui/src/hooks/useOffPeakTaskNotifications.ts`                                             | Add completed/failed/awaiting Border system notification, first baseline and weight.                                                                                                            |
|  92 |   M    |       +2/-2 | `packages/ui/src/i18n/IntlProvider.tsx`                                                            | Sync locale projecter type to accept new messages.                                                                                                                                              |
|  93 |   M    |     +116/-6 | `packages/ui/src/i18n/locales/en-US.ts`                                                            | Complete English free time tasks, status, forms, amount, History, keep-awake And the notice file.                                                                                               |
|  94 |   M    |     +107/-5 | `packages/ui/src/i18n/locales/zh-CN.ts`                                                            | Complementing the Chinese-language text.                                                                                                                                                        |
|  95 |   M    | +1018/-1226 | `packages/ui/src/settings/AutomationEditView.tsx`                                                  | Existing scheduled information forms have been converted to shared local project candidates; Most row changes are formatting.                                                                   |
|  96 |   M    |   +701/-115 | `packages/ui/src/settings/AutomationsSection.tsx`                                                  | Main view access three tabs, gray/availability, create/ edit paths, tasklists, templates, History and keep-awake banner.                                                                        |
|  97 |   A    |      +65/-0 | `packages/ui/src/settings/OffPeakEditActionsMenu.tsx`                                              | New Edit Page by Task Status Pause/Continue/Delete Wait for the action menu.                                                                                                                    |
|  98 |   A    |     +516/-0 | `packages/ui/src/settings/OffPeakEditView.tsx`                                                     | Adds creation/editor, permission/model/debate selection, draft guard, History tab and global mirroring.                                                                                         |
|  99 |   A    |     +135/-0 | `packages/ui/src/settings/OffPeakHistoryTab.tsx`                                                   | Adds a new task 0/1 line for a consolidation History, status/time map and line menu.                                                                                                            |
| 100 |   A    |     +125/-0 | `packages/ui/src/settings/OffPeakSidebarGroup.tsx`                                                 | New fungible, cross-project summary Idle-time task sidebar group.                                                                                                                               |
| 101 |   A    |     +321/-0 | `packages/ui/src/settings/OffPeakTaskList.tsx`                                                     | Adds two new rows of task cards, status sorting, queues, status actions and session navigation.                                                                                                 |
| 102 |   A    |      +75/-0 | `packages/ui/src/settings/OffPeakToolbarSelect.tsx`                                                | Add Fitness Off-Peak Draw selector below the toolbar of coposer.                                                                                                                                |
| 103 |   M    |      +23/-0 | `packages/ui/src/settingsPageHelpers.tsx`                                                          | Setup Page Support Component Support keep-awake , and so on.                                                                                                                                    |
| 104 |   M    |       +4/-0 | `packages/ui/src/store/confirmDialogStore.ts`                                                      | Increase confirmation box store type compact/destructive/close .                                                                                                                                |
| 105 |   A    |     +280/-0 | `packages/ui/src/store/offPeakTaskStore.ts`                                                        | Add task/greyscale/availability/draft Status, side-off operationId, CRUD Action and rotation to refresh.                                                                                        |
| 106 |   M    |       +6/-2 | `packages/ui/src/v4/ConversationDraftEmptyState.tsx`                                               | New task task when you insert idle.                                                                                                                                                             |
| 107 |   A    |     +114/-0 | `packages/ui/src/v4/OffPeakNewTaskEntry.tsx`                                                       | Adds guidance banner, template card, closed state and pending draft jump.                                                                                                                       |
| 108 |   M    |       +8/-0 | `packages/ui/src/v4/SessionPane.tsx`                                                               | Yes. session/new-task pane access Off-Peak Empty entrance and route.                                                                                                                            |
| 109 |   A    |      +63/-0 | `packages/ui/test/automationProjectOptions.test.ts`                                                | Verify Only Return Opened Local Workspace, Exclude recent/remote/No entry available.                                                                                                            |
| 110 |   A    |      +14/-0 | `packages/ui/test/offPeakHistoryStatus.test.ts`                                                    | Validates the History state map and the shortest long semantics.                                                                                                                                |
| 111 |   A    |      +79/-0 | `packages/ui/test/offPeakTaskStore.test.ts`                                                        | Authentication status CRUD, Operation Against Obsolete Cover, gray/availability Status.                                                                                                         |
| 112 |   M    |       +9/-0 | `packages/ui/test/settingsDataBaseDirControl.test.ts`                                              | Adjust Settings Test to Fit data-base-dir Segregation.                                                                                                                                          |
| 113 |   M    |      +25/-0 | `packages/ui/test/toast.test.ts`                                                                   | Overwrites toast varant, position, action and dismiss.                                                                                                                                          |
| 114 |   M    |     +12/-12 | `packages/ui/test/workspaceSidebarWebRemoteMobileLayout.test.ts`                                   | Authenticate Mobile hide Automations/Off-Peak And the old roadways are back.                                                                                                                    |
| 115 |   M    |       +4/-0 | `packages/web/src/main.tsx`                                                                        | Web service accessor Off-Peak Service contract/fallback assembly.                                                                                                                               |

## Mechanical verification at generation of this document

| Verify                      | Result                                                                                             |
| --------------------------- | -------------------------------------------------------------------------------------------------- |
| Changed path reconciliation | Article 115 of the text; (a) Git 115; No missing, no additional, no duplication                    |
| Commit reconciliation       | 60 of the text; Git 60; It's exactly the same order.                                               |
| `git diff --check`          | Pass.                                                                                              |
| `pnpm typecheck`            | Pass.                                                                                              |
| `pnpm lint`                 | Adopted, 0 error; Current branch output 54 warning, no corresponding code changes in this document |
