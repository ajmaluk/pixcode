# Busy Tasks (Perhaps)Off-Peak Task) Technical design

> ** Life cycle realization:** [Backstage Implementation and Life Cycle Plan](./background-lifecycle-plan.md) Defines the owner, time series, interface and validation progress. A single round of historical design by CLI Replace the entire implementation portal.

> ** Status: achieved; 2026-08-24 Synchronized Provider Factor M4 enforcement.** Current repository is covered `offPeak` Type of field, SQLite Repo, Service, scheduler/main/host Distribution, standards Provider/Model The execution chain, UI and mock. Scheduled Automation It's still in the field of independence. See the border. [Scheduled Tasks Main View](../ui/scheduled-tasks-main-view.md). **2026-08-24 Provider Config / Model Excuttion:** `client/configs.offPeak` Control exposure only; Hidden Built-in `builtin:offpeak-idle-plan` Provision Provider Static fact, Effective Model Config provides model static facts. Automatic turn submission standard Model Selection,`modelExecution` Only carry this request Auth and Child strategy; Old `turnRuntimeModel` Temporary Registry overlay and Session The model chain has been deleted.

> Auxiliary documents: `spec.md`(Current product caliber)`decisions.md`(D1–D44 (a) Historic decision-making records, `glossary.md`(Current terms)`implementation-notes.md`(Code map) Early programs in the decision-making records must be read with the follow-up supersed tag; The current behaviour is based on code, this document and the statement of achievement.

## 0. Introduction and key decision-making

** One sentence definition**: idle-time tasks = one-time backstage tasks under the Automations system (D28) - User Creates in Automations Forms title/instructions/Item/authorities/models), submission call-up, service-end round-the-clock when available FIFO Access to and control the simultaneous distribution, and create a new session at dispatch to inform the user when the user's own machine is unmanned, unobserved, idle plan processer runs to its final destination.

** Waiting for strategy. Retry-After): Clients never wait for hours - each queue answers `min(Server Retry-After, 5 minute)` (a) A single waiting period, with an infinity of detection, etc., covering an arbitrary resource gap (3 hours of waiting = ~ 36 minutes of detection), and the next detection capture, when the resources are released in advance; Queued detection exemption for re-testing budget, never counting failure. D19/D24).**

> Full D1-D44 See (options with each article and grounds for rejection) `decisions.md`. Below are the entries that determine the final structure shape:

| Decision-making                                                                   | One word.                                                                                                                                                                                                                                                                                                                                                                                                        |
| --------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| ** Nature of the mission** (D28 replace D5/D23)                                   | ** One-time back-office task under Automations**: form creation, list management, new session at dispatch; UI Everything is based on Figma's finalised version and the moon switch/locking paradigm is disabled                                                                                                                                                                                                  |
| ** Queue and go back to the service** (D18/D20)                                   | Global FIFO, each user will be at the service end; Client does not carry any dispatch policy                                                                                                                                                                                                                                                                                                                     |
| ** Mission Life Cycle Five Interface** (In millions of United States dollars)D39) | Quote. `POST /ticket`(ticket_id) Bulk `POST /ticket/status` → `POST /messages` → settle; Service ready to write costs schedulable; Local Running in sendPrompt ACK After writing, cannot be strictly equal to active by time                                                                                                                                                                                     |
| ** Stop running automatically when due** (2026-10-21)                             | Up to 3h per action ticket; Due `3106` (a) Failure to close the door and no automatic supplementation; New tickets are created manually only by the user, Continue or try again                                                                                                                                                                                                                                  |
| ** Renumbered for each request**D19)                                              | Queuing protocols are constricted in the idle plan program. Waiting for failure, no ceiling, anent loop                                                                                                                                                                                                                                                                                                          |
| **idle plan**(D11/D16/D33/D44)                                                    | Automatically send turn select hide Built-in `builtin:offpeak-idle-plan`, pass the standard Registry/ModelFactory Create Active Model; Mission handles within normal session and maintains a conglomerate running, cutting midway after approval                                                                                                                                                                 |
| ** Fee boundary**D23/D33)                                                         | Run-time Session (a) Maintenance of running attribution; Select to follow the user selection when idle and leave the file undefined                                                                                                                                                                                                                                                                              |
| ** Final write-off** (United States dollars)D22)                                  | Settle + outbox supplement, service silent time recovery loops                                                                                                                                                                                                                                                                                                                                                   |
| ** Greyscale switch**D31)                                                         | The portal is shared. `GET /api/v1/client/configs` It's... `offPeak.enable_offpeak_task` (a) Release; Model list from Built-in `builtin:offpeak-idle-plan`. Effectively open = switch true and Built-in Model list is not empty; Access remains service-end-based                                                                                                                                                |
| **Spills of scale**D39)                                                           | Special purpose `GET /ticket/availability` Back `can_take_number` and `next_take_at`; UI Ash-to-point check, actual `POST /ticket` It's still the final authority in the race.                                                                                                                                                                                                                                   |
| ** Cut and new ** (D1/D8/D17)                                                     | (a) The free pool without balance concept, sandless boxes (magnifying the existing privileges model); ticket life cycle and messages capacity Off-Peak Special, client provides mock at the same time                                                                                                                                                                                                            |
| ** Created in Session**D49 Overruled. D30-4)                                      | `OffPeakCreate`/`OffPeakList` and `Cron*` (a) The twin of the brotherhood instrumentals (Uniform creation of the portal, agent severing by semantics); Newly agreed approach `offPeak/create`/`offPeak/list` The bridge is here. `OffPeakTaskService.createTask`, with the same numbered link as the form; The tool face was sent by the host `offPeakToolEnabled` Control (not issued default = not registered) |

**Provider/Fee boundary (currently achieved)**: session model bar always displays user workspace resident model; idle plan is an auto-dispatch version of Active Model. The old adage "Anytime a person triggers a certain user key" can no longer be used:

| Timing                                     | Actions, results.                                                                                                                                                                                                                                        |
| ------------------------------------------ | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Do not create idle tasks                   | Regular dialogue/task, unrelated to idle time                                                                                                                                                                                                            |
| Automatically dispatch/renewal             | Current AutoTurn Use `builtin:offpeak-idle-plan`, turn does not restore user program until finished                                                                                                                                                      |
| Auto turn user fills during busy           | Message into existing session Queue; Turn ends with the plain message of the message Session Selection Create User Model                                                                                                                                 |
| permission approval                        | Normal session presentation/response to mission or election; Off-Peak Aggregation stays running. If granted/rejected within the current turn, continue with the same idle Action Model, do not cut user program and do not repeat Off-Peak Announcements |
| Any non-final "cancellation" to take over. | Automation terminated, files retained, and continued manually on the user key                                                                                                                                                                            |
| Continue the dialogue after the finality   | Create a new normal Loop Model, use Session Users to whom to target security program                                                                                                                                                                     |

Session Sesection is the running-time running option, which temporarily points to the idle-time model during a idle stay. The user message is changed to the normal option for the message as soon as it is accepted, and the old queue message cannot be overwritten. Normal Endurance entry retains user selection. Life of the instrument by CLI `OffPeakLifecycle` and `OffPeakTicketAuthority` Management, Host by strict schema `v4/offPeak/lifecycle` and `v4/conversation/offPeakControl` Handover of instruments, final write-back not dependent on single-wheel ferminal.

** Current service-end compact baseline**: `pixcode-server/main@ec2b18daa01b8e1b801f0691ac22153c2e56c6db` Five endpoints have been confirmed for the client to carry `X-Coding-Plan-Api-Key`; account program Team must also be carried in pairs from the same self-connected calendar snapshot `account-organization` / `account-project`, Do not rely on the service for backchecking from access key. I'm not sure what I'm talking about, but I'm not sure what I'm doing. status/settle Current read-only JWT. verifier press JWT Login program support PixCode / account program and Coding Plan Key when opaque credential validates the package and the user's affiliation; Start Plan JWT Does not belong to the credit, expressly excluded. **2026-07-22 test functional factual amendments**: account-plan Personal suite to end available; account program Team project runtime key client resolution and header transfer established, but verifier's subscription relies on `3101 coding plan is required` Reject this key, service repackaged as `500/2007`, so the Team End to End is still being tested for backend blocking. Client is forbidden to return a person key. The production of specific values such as limit, global defined values is still configured by the service-end dynamic. (a) Two hard requirements not to be lost: the mission that has been admitted is released to its final condition (3h); Active loop silent time recovery (release and release amount after client crash).

**Secred connection / credential boundary (realization of the real source)**:

```text
AppSettings snapshot
  providerFamilyDomain
  modelProviderFamilyModes[family]
  modelProviderFamilySelectedKeys[family]
OAuth credential identity
  activeProvider + pixcode JWT
             |
             v
  exact supported-connection matrix
     |-- PixCode Coding personal ---------> cached selected provider apiKey
     |-- account provider Coding personal ----> cached selected provider apiKey
     |-- account provider Team org/project ---> shared Team runtime-key helper
     `-- Start/API Key/identity mismatch/missing/stale --> typed permanent rejection
             |
             v
  OffPeakCredentialSnapshot { metadata + jwt + codingPlanApiKey }
      |                    |                       |
      |                    |                       `-- modelExecution.requestAuth
      |                    `-- availability/take/status/settle client
      `-- sanitized support over RPC --> gray-enabled UI creation gate
```

Bug root is that UI scanned all caches, while ticket client and host turn read only individual program key; The three sites do not share a self-contained profile or may mix different snapshots in one operation. Once repaired, all access points are shared host/service Memory, UI takes dissensitization only; Team Key failed to prohibit the return of a person. Active OAuth projecter must be aligned with the selected family to select or login the next operation to re-declassify after the identity change.

The root cause of Tester 's failure is different from the above-mentioned fixed client bug: the same self-selected Team snapshot has successfully reached the service; Failed after service provider calls external subscription. Naked without business code `429` It's the other way around. HTTP No flow-restricted path, no press `3103` Amount explanation. Client only fills with standard source/request-id Header, dissensive service diagnostic log and user-readable error map, without forgery of Team pick-up successful.

## 1. Background and objectives

Users submit unhurried tasks to the "time queue" and the server presses the global when the power is free FIFO Access (customer-friendly without a window concept, with a rotation of authority, D21) The task is performed by the user's own drone, which is reserved for provider (idle plan, invisible to the user) at lower cost.

** Target**: Submission portal (Automations/ Template Card, Graygate Control) D31) Queue Service-end authorization and access to execute final notification and restore the whole link (app restart/sleep without loss).

** Non-target (v1 explicitly not done; see spec §7)**: balance-guarding, window pause/scrambling, tier quota, file system sandbox, automatic guit baseline, accuracy ETA, cell phone startup/approval, automatic start-up by active task keep-awake. Current keep-awake is a global setting that stops the application idle-mounted immediately after it is activated, independently of the number of active tasks.

## 2. General structure

```mermaid
flowchart LR
  subgraph Client["z.code desktop client"]
    subgraph Renderer["renderer (packages/ui)"]
      Automations["AutomationsSection<br/>Idle-time tab + create form + template card<br/>(grayscale gated D31)"]
      TurnCard["ConversationTurnGroup<br/>Create a static card at the end of the session (D49)"]
      Sidebar["Sidebar Group grouping<br/>Idle-time task (cross-project + counting badge)"]
      Detail["Task details page/run session dialogue"]
      Store["offPeakStore (zustand)"]
    end
    subgraph Main["main process"]
      OPRouter["desktopCronScheduler<br/>OffPeakRun/Result routing"]
      Notif["renderer notification hook<br/>System notification"]
    end
    subgraph Sched["scheduler utilityProcess (resident, existing)"]
      OPTick["offPeak tick: claim schedulable task"]
    end
    subgraph Host["window Local Host utilityProcess<br/>Route by workspaceKey"]
      TaskSvc["IOffPeakTaskService<br/>create/pause/continue/cancel/list"]
      OPTool["offPeak/create · offPeak/list handler (D49)<br/>Default parsing + whitelist pre-calibration + workspace injection"]
      RunSvc["IPixCodeTaskService<br/>createTask / resume / sendPrompt"]
      Adapter["idle plan provider adaptation layer<br/>HTTP 429/3105 + Retry-After"]
      PollSync["OffPeakTaskService sync<br/>Batch POST /ticket/status → write sqlite"]
    end
    DB[("tasks-index.sqlite<br/>off_peak_tasks (including schedulable columns)")]
  end

  subgraph Server["Off-Peak Server"]
    PollAPI["Task Lifecycle API<br/>availability / ticket / ticket/status / settle"]
    Gateway["idle plan gateway<br/>Global FIFO queuing + admission<br/>HTTP 429/3105 + Retry-After"]
    Pool["LLM idle resource pool"]
  end

  Automations -->|IOffPeakTaskService RPC| TaskSvc
  TurnCard -->|onOpenAutomationsMain(id,"idle")| Automations
  Store <-->|broadcast/subscription| TaskSvc
  Sched <-->|Read and Write| DB
  Host <-->|Read and Write| DB
  Sched -->|offpeak-dispatch-request| OPRouter
  OPRouter -->|HostMessageTypes.OffPeakRun| Host
  Host -->|OffPeakRunResult| OPRouter --> Sched
  TaskSvc --> RunSvc
  OPTool -->|Reuse the same number retrieval link| TaskSvc
  Adapter -->|POST /messages| Gateway --> Pool
  PollSync -->|availability / Get number / Batch status / settle| PollAPI
  Store -->|Task status edge|Notif
```

Key points:

- **Scheduler only tasks-index** (continue automation master scheme): host domain `OffPeakTaskService` Responsible `POST /ticket` Take the number and `POST /ticket/status` Batch sync, put `schedulable`/`queue_position` Write back the task line; Scheduler claims schedulable task, no hair. HTTP; No documents. Synchronise to use a shared timer, `next_poll_at` A snapshot, not a task-by-task timer.
- ** Queue to retry only for special treatment in the provider adaptive layer**: only `providerId=builtin:offpeak-idle-plan` It's... HTTP `429/3105` Exemption from ordinary re-trying budgets; The normal provider 429 semantics remain unchanged.
- Share the schemer process and distribution conduit with automission, but** data sheets, type of message, status machine all stand-alone**, no `PixCodeAutomation` Add fields.

## 3. Area models and storage

### 3.1 TS Type ()`packages/shared/src/off-peak-types.ts` realized)

```ts
export type PixCodeOffPeakTaskStatus =
  | "queued"
  | "paused"
  | "running"
  | "completed"
  | "failed"
  | "cancelled"; // paused is new for D30-10

// D29-4: All four levels of permissions are open (Ask/Edit automatically/Plan/Full access), directly reusing the existing PixCodeTaskMode;
//The current product vocabulary is build/edit/plan/yolo (same origin of automationAgentConfigOptions), and the default is "build" (Ask for
// approval). The "bypassPermissions" | "default" two-value type of the old draft is obsolete.

export interface PixCodeOffPeakTask {
  offPeakTaskId: string; // Local primary key, also used as server task_id (stable, across multiple tickets)
  serverTicketId?: string; //Snowflake ticket_id returned by server-side retrieval; updated every time re-retrieval (D26)
  title: string; // Form Task title (D28)
  conversationId?: string; // Host conversation taskId; D30-8 creates a conversation without a pre-built one, and backfills it after the createTask is dispatched for the first time.
  sessionId?: string; // Backfill after the first run; continue running/interrupt recovery Use resume
  prompt: string; // Form Instructions
  permissionMode: PixCodeTaskMode; //Fourth permission level (D29-4), default "build" (Ask before changes)
  model?: string;
  thoughtLevel?: string; // Reasoning strength (D34, aligned with automation); the default is workspace.
  workspaceKey: string; // resolveWorkspaceKey rule
  workspacePath: string;
  workspaceIdentity?: string;
  status: PixCodeOffPeakTaskStatus;
  queuedAt: number; // Local scheduler FIFO/display sorting; server FIFO is based on ticket creation order
  startedAt?: number;
  endedAt?: number;
  failureReason?: string;
  filesChanged?: number;
  settledAt?: number; // Final write-off server ack (D22)
  historyDeletedAt?: number; // Only controls local History visibility
  registeredAt?: number; // POST /ticket ack time
  schedulable?: boolean; // Server ready snapshot
  queuePosition?: number;
  nextPollAt?: number; // Server-side recommended time snapshot; shared sync timer consumption
  createdAt: number;
  updatedAt: number;
}

// Batch POST /ticket/status's synchronization snapshot is written back to the task line for the scheduler to read across processes:
// registeredAt (number taken successfully) / schedulable (server ready) / queuePosition / nextPollAt.
// The creation quota is not derived from client/configs.limit or local count; D39 availability only takes UI snapshots,
// POST /ticket of 429/3103 is always the final admission authority.
```

protocol extension point (compliance) AGENTS.md_Other Organiser `packages/shared/src/pixcode-protocol/index.ts` + `validation.ts` Run-time schema:

- `HostMessageTypes.OffPeakRun` / `HostResponseTypes.OffPeakRunResult`(MIKE PLAYING) CronRun/CronRunResult).
- `schedulerProtocol.ts` Add `offpeak-dispatch-request` / `offpeak-dispatch-result` Message right.
- By independence, renderer `IOffPeakTaskService` RPC Use `getTakeNumberAvailability` / `createTask` / `updateTask` / `cancelTask` / `pauseTask` / `continueTask` / `deleteTask` / `deleteHistory` / `list` / `get`. Picking numbers, batch synchronization, retrieving numbers and settle outbox driven within service; ~~`offPeakRunNow`~ Has been by ~ D32 Delete.
- **D49 Creates** in session: add angentjohost protocol method `offPeak/create`(params `pixcodeOffPeakCreateParamsSchema` = title/prompt Required + permissionMode/model/thoughtLevel Optional; Result is** the division union** `{ok:true,task} | {ok:false,failureStage,errorCategory,errorCode}`, Failed to classify cross-negotiated authentication, prohibition of downgrading to string) and read-only `offPeak/list`. Mission Snapshot `pixcodeOffPeakTaskSnapshotSchema` It's the smallest face: not exposed. `serverTicketId`(Cross-Boundary Ban) and `providerName`(purely dimensional) Workspace does not enter protocol parameters, injected by host from the current session closed package (symmetric) `automation/create`).
- **D49 Tool-based flag**: `session/create` and `session/resume` Params plus `offPeakToolEnabled?: boolean`, and registered `SESSION_CREATE/RESUME_OPTIONAL_COMPAT_FIELDS`- Old app-server It's... `.strict()` Schema does not recognize downgrades (does not include the field = tool is not registered, direction is secure). Resume must be accompanied by: otherwise cold restoration and reconstruction runtime loses tools (and `toolAllowlist` The same reason.

### 3.2 sqlite(tasks-index,`OffPeakTaskRepo` Simulate `AutomationRepo`)

```sql
CREATE TABLE IF NOT EXISTS off_peak_tasks (
  off_peak_task_id   TEXT PRIMARY KEY,
  server_ticket_id   TEXT,
  title TEXT NOT NULL DEFAULT '', -- form Task title (D28)
  conversation_id TEXT, -- host conversation taskId; backfilled after createTask when D30-8 is dispatched
  session_id         TEXT,
  prompt             TEXT NOT NULL,
  permission_mode TEXT NOT NULL, -- PixCodeTaskMode permission level four (D29-4), default 'build'
  model TEXT, --Only the stock selection is migrated; the new version is written to NULL
  thought_level TEXT, -- only the existing stock is selected for migration; the new version is written to NULL
  model_selection TEXT, -- completely freezes the ModelSelection JSON; execution must not read back the old two columns
  workspace_key      TEXT NOT NULL,
  workspace_path     TEXT NOT NULL,
  workspace_identity TEXT,
  status TEXT NOT NULL, -- seven states (including paused, D30-10), see §5
  queued_at          INTEGER NOT NULL,
  started_at         INTEGER,
  ended_at           INTEGER,
  failure_reason     TEXT,
  files_changed      INTEGER,
  settled_at INTEGER, -- final write-off server ack time; NULL = not written off (7.7/D22)
  history_deleted_at INTEGER, -- only hide local History lines, do not delete task/session
  registered_at INTEGER, -- POST /ticket ack time
  schedulable INTEGER NOT NULL DEFAULT 0, -- server ready snapshot
  queue_position     INTEGER,
  next_poll_at INTEGER, -- The server proposes a polling time snapshot; currently driven by a shared timer
  -- Scheduling claim (single-flight, reusing automation's BEGIN IMMEDIATE + running 0→1 mode)
  claim_running      INTEGER NOT NULL DEFAULT 0,
  claimed_at         INTEGER,
  attempt_count      INTEGER NOT NULL DEFAULT 0,
  last_error         TEXT,
  created_at         INTEGER NOT NULL,
  updated_at         INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_off_peak_pick   ON off_peak_tasks(status, queued_at);
CREATE INDEX IF NOT EXISTS idx_off_peak_ws     ON off_peak_tasks(workspace_key, status);
```

`OffPeakTaskRepo` Key approaches: `create` / `claimDue(now)`(`BEGIN IMMEDIATE` Service recognition `queued + schedulable=1` 10 min sale claim retrievable) / `markRunning` / `markTerminal` / `releaseClaim` / `recoverInterrupted()` / `requeueForContinuation` / `setPaused` / `delete` / `markHistoryDeleted` / `markSettled` + `listUnsettledTerminal` / `updateSchedulingSnapshot`. Initialization saves the old library value `awaiting_approval` Move As `running`. `countNonTerminal/countActive` For statistical purposes, no longer D36 The local creation level judgement.

## 4. End-to-end data flows

### 4.1 Submission flow (at any time)

```mermaid
sequenceDiagram
  participant U as user
  participant UI as Automations create form (renderer)
  participant Svc as IOffPeakTaskService (host)
  participant Repo as OffPeakTaskRepo
  U->>UI: Entry (Automations button/template card pre-filled)
  UI->>Svc: GET /ticket/availability (when entering the page)
  alt can_take_number=false
    Svc-->>UI: Create button grayed out + next_take_at Tooltip; check again at the point
  else loading / query failed
    Svc-->>UI: Create entry disabled; waiting for manual or automatic refresh
  else can_take_number=true
  U->>UI: Fill in title/instructions/project/permissions/model → Create Idle-time task
  UI->>Svc: offPeakCreate({title, instructions, permissionMode, model, workspace...})
  Svc->>Svc: POST /ticket to get the number (task_id=offPeakTaskId)
  alt 429/3103 limit exceeded (D39: concurrency race condition after query)
    Svc-->>UI: Display "Free tier limit reached"; do not drop tasks; refresh availability
  else Number retrieval successful
    Svc->>Repo: create(status=queued, server_ticket_id, position)
    Svc-->>UI: List new card #N in queue, sidebar Group +1
  end
  end
```

Key trade-offs (%1)D30-8 Revised D25 Old trade-offs: ** Create table data only + take number, without pre-engineered dialogue**. Sending `createTask` New session (CronRun-System) and backfill sessionId; The interruption of an existing task line can still be restored as a result of the same session; This is a valid exchange of votes CLI control interface continues, no re-issuance. The sidebar Group group entry clicks on the task details page when there is no session, and there is a session after which you can speak directly.

### 4.2 Movement control + access flow (after authorization)

```mermaid
sequenceDiagram
  participant S as scheduler (utilityProcess)
  participant DB as tasks-index.sqlite
  participant M as main (desktopCronScheduler Off-Peak route)
  participant H as host (IPixCodeTaskService)
  participant A as idle plan adaptation layer
  participant G as server gateway
  When the loop has non-final tasks, the shared timer presses next_poll_after
    H->>G: POST /api/v1/off-peak/ticket/status {ticket_ids≤100}
    G-->>H: queued/ready/active/expired/settled/not_found + position
    H->>DB: write schedulable / queue_position / next_poll_at
  end
  loop scheduler tick
    S->>DB: Claim the task with scheduleable=1 (single-flight)
  end
  S->>M: offpeak-dispatch-request {offPeakTaskId, conversationId, sessionId?, prompt, permissionMode, ...}
  M->>H: HostMessageTypes.OffPeakRun
  Note over H: CreateTask for the first time and register the resident execution, and then submit the idle Selection and ticket context<br/>The ticket exchange only calls the offPeakControl of the existing session, and no longer sendsPrompt
  H->>H: sendPrompt(taskId, prompt, modelSelection, modelExecution)
  H->>DB: markRunning after successful first admission, enable life cycle event consumption
  H->>M: OffPeakRunResult {ok, sessionId, lifecycleManaged: true}
  M->>S: offpeak-dispatch-result
  Note over S: LifecycleManaged no longer overwrites the lifecycle status written by Host
  H->>A: agent loop first model request
  A->>G: POST /api/v1/off-peak/anthropic/v1/messages (ticket + double voucher)
  alt flow restriction (thin valve D19)
    G-->>A: HTTP 429 / code 3105 + Retry-After
    A->>A: min(Retry-After,5min) detection (guaranteed number·exemption budget·excluding failure, D24)
  else admission
    G-->>A: Streaming response
  end
```

- Sending failed (no host / host dropped error) press automation with transient to avoid retrying (%1)`DISPATCH_RETRY_BASE_MS` A single series constant).
- ** No window to miss (%)D21**: Nothing happens until machine sleep / app is left open, and when returned to the task of queued recommences the rotation and dispatch (formerly D9 is natural). Unutomination `MISFIRE_GRACE_MS` skip logic.
- Consistency is controlled by the service. D20): The client initiates all queued missions in the order of entry during the authorization period, with each user actually getting the amount and the gateway to determine; The unincorporated tasks are kept in line for display. The document conflict risk with the workspace is consistent with the user running multiple conversations manually and without adding a new isolation.

### 4.3 Run-in Queued Flows D19) Each request is likely to occur

```mermaid
sequenceDiagram
  participant L as agent loop (runtime)
  participant A as idle plan adaptation layer
  participant G as server gateway
  L->>A: Nth model request
  A->>G: POST /api/v1/off-peak/anthropic/v1/messages
  G-->>A: HTTP 429 / code 3105 + Retry-After (resources are tight)
  Note over A: abort-aware backoff; does not consume the normal retry budget;<br/>The local state is still running (no independent waiting state)
  A->>G: Try again
  G-->>A: admitted + response
  A-->>L: Return normally (loop only senses "slow")
```

Adaptive layer rules (achieved from `apps/pixcode-cli/packages/adapters/src/model/offpeak-retry.ts` and by generate/stream Runner call; Only `providerId=builtin:offpeak-idle-plan` Entry into force:

- ** One-time waiting time**: long waiting time = `min(Server Retry-After or default 60 Second, 5 minute)`; Long wait for detection, such as short clamp x limitless swirl, to be interrupted by abort.
- ** Exemption from the trial budget**: HTTP 429, or business code 3105, under `ModelRetryReason.OffpeakQueued`, runner keeps/reverts attempt, so that capacity is not consumed by the ordinary re-test budget; The other provider doesn't go to that branch.
- **stream secure boundary**: only not yet generated provider-visible Try again when you output, and do not replay after crossing the visible boundary.
- ** First relinquishment (rule 1, final change from instrument) TTL **: not implementing the abandonment logic alone in the appropriate stratum - queued first request to hang the gateway, ready 5min TTL Due naturally. `400/3102` ~ Failure to stop (§ 4.6) and wait for the upper border ~ TTL + a 5-min clamp detector 10-min, meets the rule of intent (no-alleged agent loop) and a minimum set of status machines; No new tickets will be automatically requested for that error.
- Could not close temporary folder:%s
- Request head infusion with run-field projecter configuration belt: `X-Off-Peak-Ticket-ID` / Double Certificate JWT + `X-Coding-Plan-Api-Key`, D23/D26 I'll do it with my hands.

### 4.4 Mission / exclusion boundary D44)

D11/D27 Used to design "Sensitivity Pauses Pilot waiting state Practises user program after approval and suggests quotas". Current run-time idle Active Model Override the entire autoturn, permission/elicitation Do not end turn; The final code is therefore only reused. Normal session confirms, no second set is created Off-Peak Status and notification.

```text
Automatic turn (active turn model = builtin:offpeak-idle-plan)
  └─ permission_request (take the existing general permission link)
       ├─ Normal session display and collect approval/rejection
       ├─ Local Off-Peak task remains running
       └─ After response: continue with the same turn
            ├─ Still using builtin:offpeak-idle-plan
            └─ Does not trigger Off-Peak dedicated notifications or quota prompts

automatic turn terminal
  └─ End idle Active Model/Request Auth → ready / drain user queued messages
```

User input for run session still from CLI CommandInbox is the only one admitted. `modelExecution.offPeak` Only carry memory executing identity; Based on the current execution relying on resolution, the ticket exchange controls do not enter transcript. User take-over is not equivalent to cancellation: the sub-wheel has been started and subsequent recovery and notification has triggered the user model.

### 4.5 Interruption recovery (app restart / machine awakening)

Start path: scheduler process (app, single example, before any dispatch) calls on startup `OffPeakTaskRepo.recoverInterrupted()` —— `running`/ Timeout Call Back `queued` Next tick re-assigns when authorized ticks `session/resume` The same session poach to continue the running hint. If the old library exists as a historical reserve value `awaiting_approval`, Repo initially migrates to running. Repeat the previous reminder from where it left off... do not start over, do not reissue original; The difference between first and last runs is = Is there a line? conversationId.

### 4.6 Obsolete instruments cease to have automatic numbers (2026-10-21)

The service-end design has been revised by 2026-10-21 `pixcode-server/main@7e1e1b6`):`3102` I'm sorry, I'm sorry. `3106` This means that the active run is timed out, `3104` denotes other invalid instruments. Expiry if not activated or not settle; The number of active tickets is still included in the amount on the date of creation. The client identifies the two types of expired, but does not resume automatic application for new tickets. Automatic patches do not have remote configuration switches; This time, the direct removal of the service layer is automatically activated at three points.

```mermaid
flowchart LR
  Q[Queue ticket expired or legacy ticketless task] --> F[failed retain original ticket and session]
  R[Running 3102 / 3106] --> N[CLI ticket_needed]
  N --> F
  F --> C [Cancel original resident execution and background work]
  C --> S [Use settle outbox to write off the original ticket]
  F --> U[User manual retry]
  U --> T[Create new ticket]
  P[paused ticket expired] --> M[waiting for manual Continue]
  M --> T
```

`OffPeakTaskService` It's the only local free time state that owns it: write first `failed`, then cancel through existing enforcement controls CLI Life cycle, preventing lateness overwhelmed failure. Failed to write to the instrument and state of the atomic check view, the old ballot poll cannot override the new vote obtained manually by Continue. Repeating due, subsequent sync, and rebooting cannot be supplemented. (b) The implementation of the action already taken by the user ignored late exchange of ticket notices; Disktop continuous and mobile replayable services are reused with the same Host service, without new UI status, protocol field, durability or timer. When manual supplements fail, the rotation can only end the invalid task and the user cannot continue to be called.

Client Adapter with CLI The life cycle of sharing outdated codes, `3102` / `3106` Both trigger host failed closing; `3104` Failure to comply with invalid requests does not trigger the exchange of tickets. The original error number is kept in the model error and not integrated into the same business code. This restoration does not return or restore historical amounts. History D26/D27 The automatic renewal rule is replaced by this section.

Chat banner received clear. `3102` in which the operation of the equipment is not online, the amount of the equipment has been returned and the task recreated; `3106` Still indicates running timeout. Only historical errors of generic expired tags using a stand-alone file without mapping to `3102`, avoid returning the amount of time spent on running an active mission. Only the error displays are adjusted here and the amount is still accounted for by the service, Host `ticket_needed` This post is part of our special coverage Syria Protests 2011.

### 4.7 Create stream in session(s)D49)

#### Todo103 Integration award: tool model configuration reconnection

Keeps yolo created by the tool, a bottom-list model, a default for the highest reasoning slot, and session binding/regression/misensitization. Model fact to current `OffPeakClientConfig.modelSelectionView`, don't restore old `allowedModels`, `allowedModelConfigs`,`reasoning.levels/defaultLevel` Or a branch of the slot by model.

```text
Tool creation request
  -> Already have getCodingPlanSupport to confirm the current account Family
  -> The precise Off-Peak Provider of the Family in the Selection View during the current idle time
  -> parse model (explicit: case matching; default: last in the list)
  -> Default gear reuse completeNewModelSelection (values ​​from low to high, take the last position)
  -> Structured ModelSelection + workspace + boundSessionId
  -> Original createTask number retrieval and persistence
```

Can't replace another Family candidate model; No supported account/domain model stabilizes the return to the client without creating a classification, no numbering, no default selection. Visible slots currently available createTask Verify, do not overwrite it by default. The rule is used only for new tool tasks and does not bind existing Ticket and does not modify the fixed execution option. The doorbar is still in place for the existing client/recreation portal, without the consolidation to redo the sync system.

Tool call to create ** the same pick-up link as the form**`OffPeakTaskService.createTask`), the difference is only between the entry and the default resolution: the tool is still defaulted yolo/Last/highest of the account-based model list (D49-4# For the "speak and leave" no one's word. # The form maintains the interactive and complete selection of the current Security View submission, and does not restore the historical workspace default file by introducing a tool interface.

```mermaid
sequenceDiagram
  participant M as model (user interaction turn)
  participant H as CLI tool handler (off-peak.ts)
  participant P as offpeak-port (bootstrap)
  participant S as pixcodeAgentService (host)
  participant Svc as OffPeakTaskService
  participant G as server ticket API
  participant UI as ConversationTurnGroup
  M->>H: tool_use OffPeakCreate {title, prompt, ...}
  H->>H: assertNotOffPeakTurn (rejection in idle time; release in automation round D49-3)
  H->>P: offPeakPort.create(input, {sessionId})
  P->>P: activeOffPeakTaskId reject when hit (third depth)
  P->>S: requestClient(offPeak/list) (D50 binding guard: This session has unfinished tasks and is rejected, and the query fails fail-closed)
  P->>S: requestClient(offPeak/create {…, boundSessionId})
  S->>S: Default parsing + model whitelist pre-calibration + workspace closure injection
  alt Grayscale is off / configuration is missing / whitelist is empty
    S-->>P: {ok:false, client_validation/offpeak_disabled}
  else model is not in allowed_models (trim + case-insensitive matching)
    S-->>P: {ok:false, client_validation/model_not_allowed}
  else
    S->>Svc: createTask(...) (same entry as form)
    Svc->>G: POST /ticket to get the number
    alt 429/3103 quota exhausted
      G-->>Svc: Wrong amount
      Svc-->>S: {ok:false, quota_3103}
    else Number retrieval successful
      Svc->>Svc: repo.create(queued, session_id=boundSessionId) + wake up scheduler
      Svc-->>S: {ok:true, task}
    end
  end
  S-->>P: Discrimination and joint return as is (no respondError, classification fidelity)
  P-->>H: outcome
  alt ok:false
    H-->>M: CoreError(Give actionable copy by category,recoverable:false)
  else ok:true
    H-->>M: {task, message}
    Note over UI: Render the static card at the end of the wheel after the reply is completed<br/>Moon + Title + Snapshot of the position when created
    UI->>UI: click → onOpenAutomationsMain(offPeakTaskId,"idle")<br/>→ offpeak- prefix shunt → offpeak-edit view
  end
```

**Turn border three layers deep** (in contrast to cron, the biggest copy trap):

```text
                        ┌─ Ordinary users turn ──────── OffPeakCreate ✅ OffPeakList ✅
This round of identity determination ────────────┼─ cron automation turn ─ OffPeakCreate ✅ (D49-3 combination gameplay) ✅
                        └─ Distribute at leisure turn ──────── OffPeakCreate ❌ ✅

The three-layer interception of the idle wheel (any layer is independently established):
  L1 provider request boundary buildTurnDisallowedTools / buildTurnToolDisallowlist
                         ← host dispatches toolDenylist:["CronCreate","OffPeakCreate"] (D45+D49-2)
                         ← isOffPeakCreateRestrictedTurn three signals:
                            Explicit offPeakTaskId (main) ∥ queryId "offpeak-" prefix (resume cover)
                            ∥ denylist already contains OffPeakCreate (busy merge path)
  L2 handler execution boundary assertNotOffPeakTurn(context.offPeakTurn) → PermissionDenied
                         Agent/Bash explicit and automatic background, SendMessage use ordinary executors; independent workflow execution is still prohibited
  L3 protocol port boundary offpeak-port read record.activeOffPeakTaskId → reject, do not send protocol request
  (D50 binding guard level 3: port reading offPeak/list top-20 quick rejection → service createTask before taking the number
    repo.hasActiveBoundTask exact preflight → partial unique index idx_off_peak_bound_active on INSERT off TOCTOU,
    The last two levels return session_bound, machine review CR-02)

⚠ Off-time exclusive restrictions are independent of AUTOMATION_MUTATION_TOOL_NAMES. Core and Bootstrap unified consumption
  shared OFF_PEAK_EXECUTION_TOOL_DENYLIST; the scheduling entry of services additionally restricts CronCreate.
  Don't mix idle-time exclusives into regular cron automation rounds.
```

**Segregation of tool registration and creation of access (3.12.2)**:

```text
Host service assembly + local workspace (not connected to the Internet)
  -> workspace policy / legacy create-resume / V4 createSession flag
  -> createRecord injects OffPeakPort -> Main Runtime registration tool
Tool OffPeakCreate -> Approval/Call Guard -> Host reads grayscale/package/model -> createTask/Get number
Tools OffPeakList -> Host local list, filter by workspaceKey
```

Local capacity conditions only check dependent assembly, remoteSessionId with remote workspaceIdentity; Do not use clit config. Keeps the workspace policy to cover V4 subscribbe cold recovery, without adding a host or restoring a channel. Greyscale closure/reading failure only affects the actual creation of the call; The page entrance continues to be controlled by greyscale. Old Host does not register when not providing flag, old CLI method-not-found Still downgraded. Active Runtme without dynamic reconstruction tools.

** Tie session dispatches. D50,`dispatchOffPeakRun` Three branches, pure functions `resolveOffPeakDispatchKind`)**:

```mermaid
flowchart TD
  A[scheduler claim → host OffPeakRun] --> K{conversation_id?}
  K -- non-empty --> R[resume: resumeTask same as session<br/>setMode → continuation prompt word + single execution of complete Selection]
  K -- empty --> B{session_id?}
  B -- empty --> I[init (form): createTask new session<br/>stamp offPeakTaskId → task prompt]
  B -- non-empty --> P[bound-first-run (created within session)]
  P --> D{listDeletedTaskIds contains this session?}
  D -- Yes --> PERM[OffPeakBoundSessionDeletedError<br/>permanent → failed]
  D -- No --> S{tasks-index status === running?}
  S -- Yes --> BUSY[OffPeakBoundSessionBusyError<br/>transient → releaseClaim + backoff<br/>⚠ No session configuration is written]
  S -- No --> RES[resumeTask (stamp offPeakTaskId → sidebar idle group)<br/>setMode(yolo default)<br/>sendPrompt task original prompt + single execution complete Selection, toolDenylist]
  RES --> MR[markRunning: conversation_id = session_id]
  MR -.End of task round.-> T{outcome}
  T -- succeeded --> C[completed]
  T -- stopped (user clicks Stop) --> X[cancelled, ticket invalid]
  T -- Others --> F[failed]
```

The details of the crash link: CLI `session/send` Just looking. `record.activeAbortController`, there is a -32010 direct refusal (user interface input to walk v4 queues without bumping); `setMode` There is no such inspection, so detection must take place before writing configuration. Most report non-permanent errors Scheduler `releaseClaim` Queued, `attempt_count+1` 30s. 2 n-1) a ceiling of 15m, no-number limit; If the document is expired during retest, sync ends with the same task_id renumbering.

Integration connection constraints: no initial or continuing runs should be left alone setConfigOption(thought_level). File entered with frozen ModelSelect selectionScope=execution, co-execution with Ticket Request Auth; Could not close temporary folder:%s Session. Keeps the busy/deleted detection, Mode settings and attribute tags and does not add pre-transmitee account syncs.

**card jump-readiness signal**: creation of a library with anent directly in the session, without going through UI `offPeakTaskStore`; And the store. `loading` The opening value is false (" unloaded" and "mounted" indissociable). `AutomationsSection` Copy that. `offpeak-` Prefix Force on navigation `refresh()`, with the "Run-up of this navigation id completed" as the only ready signal, then re-decipher found/missing; `refresh()` Failed `store.error`, the list is not credible at this time `unavailable`: tab when idle and hints that "List Load Failed" does not miss targetNotFound(review CR-01); tab navigation effect does not pre-consumption when an offpeak details navigation exists (`onOpenAutomationConsumed` # Will clear id with tab at the same time #

## 5. Status machines

```mermaid
stateDiagram-v2
  [*] --> queued: offPeakCreate (form creation + number retrieval)
  queued --> paused: User Pause (stop distribution, tickets stay in queue)
  paused --> queued: Continue (tickets are alive and restored / tickets are invalid and the number is manually retrieved)
  paused --> canceled: delete task
  queued --> running: server ready + claim dispatch + sendPrompt ACK
  queued --> canceled: The user canceled/delete the conversation
  running --> completed: agent loop terminates normally
  running --> failed: unrecoverable error
  running --> canceled: canceled by user
  running --> queued: app restart recycling
  running --> failed: 3102/3106 ticket expired
  completed --> [*]
  failed --> [*]
  cancelled --> [*]
```

Migration table (who triggers, who perpetuates, side effects):

| Migration                | Trigger                                                          | Enduring                                         | Side effects                                                                                 |
| ------------------------ | ---------------------------------------------------------------- | ------------------------------------------------ | -------------------------------------------------------------------------------------------- |
| →queued                  | Automations Create Form RPC(Calling successfully)                | Repo.create                                      | List of new cards #N in queue, sidebar Group +1                                              |
| queued→paused            | UserPause()D29-3)                                                | Repo.setPaused                                   | Stop dispatching; Stay in line.                                                              |
| paused→queued            | User Continue                                                    | Repo.setPaused                                   | Reactivate rounds and dispatches                                                             |
| queued→running           | Service ready + scheduler/host Pie-Pee. `sendPrompt` Back ACK    | Repo.markRunning + Backfill conversation/session | Status strip cut " in progress "; At this point, messages may still be waiting for 429/3105. |
| queued→cancelled         | User cancels/deletates (confirms bullet windows)                 | Repo.markTerminal                                | Move out sidebar group (~ immediately execute ~) D32 Cut it off!                             |
| running→completed/failed | host listen to problem event                                     | Repo.markTerminal                                | Notification + Move Out Group + files_changed Backfill                                       |
| running→queued           | recoverInterrupted Or host recognition `off-peak-ticket-expired` | Repo Recovery/`requeueForContinuation`           | Keep the same session, renumber                                                              |

Non-variant calibration point (Repo layer guard): terminal non-reversible; Single Job Recognition single-flight(Repeated distribution), no local ceiling between assignments (D20).

Interactive Borders D30/D44: queued Pause/Delete/Editor, Paused has Continue/Delete/Edit, Running has canceled, final is Delete/Read only. permission/elicitation Only in ordinary session; Run session does not lock the message, the message will only start when the user model is restored.

## 6. Module design elements

| Module                                                | Changes                                                                                                                                                                                                                                                                                                                                                                   | Reference                                                                                                                                                                                         |
| ----------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | --------------------------- |
| `packages/shared`                                     | `off-peak-types.ts` New; protocol/validation/channels Extend OffPeakRun Messages Correct                                                                                                                                                                                                                                                                                  | `automation-types.ts`                                                                                                                                                                             |
| `packages/services/src/session/offPeakTaskRepo.ts`    | Achieved, see §3.2                                                                                                                                                                                                                                                                                                                                                        | `automationRepo.ts`                                                                                                                                                                               |
| `packages/services/src/session/offPeakTaskService.ts` | Create numbers, cancel, Pause/Continue Edit, Edit, History tombstone, Batt-size ticket sync, graft, scheduler wake with settle outbox                                                                                                                                                                                                                                     | `automationService.ts`                                                                                                                                                                            |
| `packages/desktop/src/scheduler/`                     | `index.ts` Increase offPeak tick branch (advertise schedulable task + send message); `schedulerProtocol.ts` New news is right.                                                                                                                                                                                                                                            | Existing cron pick                                                                                                                                                                                |
| `packages/desktop/src/main/desktopCronScheduler.ts`   | Added to existing route: forward OffPeakRun/Result With Scheduler make                                                                                                                                                                                                                                                                                                    | CronRun Route                                                                                                                                                                                     |
| `packages/desktop/src/host/index.ts`                  | Lazy costumes. Off-Peak runtime; Precise selection to save on task for first time createTask(bound session resume), continued paragraph resume; Execute identity while submitting idle and request Auth, subscribe to visible lifeline, to existing CLI Exchange of tickets/removed controls                                                                              | CronRun Processor                                                                                                                                                                                 |
| idle plan provider                                    | Hide Built-in Config Save Endpoint/models/access; Send Only Construct JWT + Coding Plan Key + Ticket header execution-scoped Model Tie it down, don't fall. Config/Registry View/session/workspace catalog; Compatible layer realization 429/3105 Retry agreement (§4.3)                                                                                                  | Provider Config + `offpeak-retry.ts` + generate/stream runner                                                                                                                                     |
| `packages/ui`                                         | Extension: Idle-time tab/Create form/list card/History; New task page guidebar + template card; Sidebar Group system grouping; (a) Maintaining a wake-up switch (three-entry mirror); `offPeakStore`                                                                                                                                                                      | `AutomationsSection` / `automationManagementStore`(Direct extension)                                                                                                                              |
| Announcements                                         | `useOffPeakTaskNotifications.ts` I'm not sure I'm going to do this. completed/failed/awaiting (a) Issuing desktop notifications on a sideline; Awaiting varant suspended due to non-availability of production                                                                                                                                                            | —                                                                                                                                                                                                 |
| i18n                                                  | PRD § 8 List `en-US.ts` / `zh-CN.ts`(Deleted entry for the cut-off field)                                                                                                                                                                                                                                                                                                 | —                                                                                                                                                                                                 |
| ** In-session tool (in **D49)\*\*                     | `contracts/src/tools/off-peak.ts` + `interfaces/off-peak.port.ts`(zod v3 mirror, prohibition effect share); `core/src/tool/handlers/off-peak.ts`(handler + tool entry,`needsApproval:true`);`core/runtime/methods/turn-loop-state.ts` It's... `isOffPeakCreateRestrictedTurn` (a) With an independent constant; `registerBuiltInTools` It's... `includeOffPeak` The door. | `tools/automation.ts` / `handlers/cron.ts`(** Defence is the opposite, do not copy as a whole**)                                                                                                  |
| **Conclude bridge (in millions of US dollars)D49)**   | `bootstrap/pixcode-protocol/offpeak-port.ts`(By) automation-port Simplified: None checkTaskBinding, do not inject session running, do not freeze headings; `server-operations.ts` Only `offPeakToolEnabled=true` , at which time the port is injected; `prompt-turn.ts`/`session-flow.ts`/legacy path maintenance `activeOffPeakTaskId`                                   | `automation-port.ts`                                                                                                                                                                              |
| **host Organization D49)**                            | `pixcodeAgentService.ts` ♪ of the offPeak/create                                                                                                                                                                                                                                                                                                                          | `list` handler, `isOffPeakToolSupported`, default resolution (`resolveOffPeakToolSelection`); `node.ts` previously injected the quote holder (service singleton created before the agent service) | `automation/create` handler |

UI Compliance: modified `packages/ui` Read it before `DESIGN.md`; Log goes. `packages/ui/src/logger.ts`; Service Level Log `createServiceLogger("off-peak")`- Queue to retry the record. `debug`(HF), claim/dispatch/access/end-use `info`See. AGENTS.md Log level rule.

## 7. Service-end compacts and client synergies (real interface + mock in process)

### 7.1 Overview of service-level responsibilities

| Module                     | Duties                                                                                                                                                                                | Client docking points                                                                        |
| -------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------- |
| Ticket Life Cycle API      | `availability` Quickshot. `POST /ticket` Numbers, batches `POST /ticket/status`, press ticket settle; Service self-propelled Quueed ready, client-wheeled inquiries only              | host `OffPeakTaskService` BatchSync Writing schedulable/Bits; UI Presentation Que position   |
| Line up and access gateway | **Sole source of queue**: Create order maintenance by service typet FIFO; and requests for capacity access for messageages; Not enough capacity to return HTTP 429/3105 + Retry-After | idle plan projecter adapter (single special retry module)                                    |
| idle plan projecter side   | JWT + Coding Plan Key Rights; ticket ready/active (b) Receive requests; 3h hard ceiling for active ticket                                                                             | Memory id `builtin:offpeak-idle-plan`, do not write provider store/session/workspace catalog |

### 7.2 Status of service end to be maintained

- **FIFO Waiting for queue**: To access the ticket collection and the order in which its service is created.
- ** Active loop collection**: Unfinished tasks that are accessed by each user as the basis for the decision on "Run-in-Priority". ** There must be time recovery**: no more requests from client-crash missions, and the service should remove them from active collections, release and release levels after N minutes of silence, otherwise the amount leaks. Priority Queue Design Target:** Ensures that the same session requests are completed as continuously as possible** to avoid chronic hunger in the loop.
- **Resource level ready plus amount**: service-end decision on when ticket will be promoted from queued ready; The client only consumes a lot of bitus results, not counting local windows.
- ** Interval interval**: service end down `next_poll_after`; Client clamp down to 5 seconds to 5 minutes and schedule with shared timer.

### 7.3 API Contracts

Mission Life Cycle Five Interface (Pyramid)D39: **Assessment snapshot Script mass check state Typologies Supreme** `/api/v1/off-peak`. Client submits stable `task_id` Snowflake `ticket_id`, always using ticket_id.

```http
# 0. Authentication (common to all interfaces; settlement only requires JWT)
Authorization: Bearer <pixcode-jwt>
X-Coding-Plan-Api-Key: <coding-plan-api-key> # Original key, the server verifies coding plan qualification; not required for settlement
account-organization: <organizationId> # Only account provider Team; sent in pairs with project
account-project: <projectId>

# 0. Query whether a new ticket can be created (snapshot when calling; idempotent numbers for existing unexpired tickets are not restricted by this result)
GET /api/v1/off-peak/ticket/availability
→ { can_take_number: true }
→ { can_take_number: false, next_take_at: 1783908000000 } # Unix milliseconds

# 1. Get a ticket (client task_id → server Snowflake ticket_id; you can get a ticket again after the same task_id expires, and the quota will be calculated once)
POST /api/v1/off-peak/ticket   { "task_id": "task_xxx" }
→ { ticket_id, task_id, state, accepted, position, next_poll_after, queued_at | ready_deadline }
→ 429/3103 + data.next_take_at # The number quota is exhausted; the final admission is guaranteed

# 2. Check the status in batches (use ticket_id; only non-final tasks will be rounded, and the interval is next_poll_after; only observe the status that has been advanced by the server)
POST /api/v1/off-peak/ticket/status   { "ticket_ids": ["…"] }   # ≤100
→ { next_poll_after, tickets:[{ ticket_id, task_id, state, position, active_deadline }] }
# state ∈ queued|ready|active|expired|settled|not_found; ready → client schedulable
# Note: The client running is written after sendPrompt ACK, which may be earlier than the server active.
# Does not exist/is not the person → { ticket_id, state:"not_found" } (HTTP 200)

# 3. Adjust the model (= Anthropic /messages; the first one will be sent within 5 minutes after ready, that is, ready→active, and a 3h window will be obtained)
POST /api/v1/off-peak/anthropic/v1/messages
X-Off-Peak-Ticket-ID: <ticket_id> # body native Anthropic Messages
# 429/3105 Model concurrency is full → With Retry-After, press D24 to retreat (note the 3h active budget)
# 400/3102 ready expired, 400/3106 active timed out; 400/3104 other invalid tickets → failed to close, no automatic number replenishment (§4.6)
# 400/3006 model is not in allowed_models; 499/3011 client canceled (expected); upstream status/SSE direct transparent transmission

# 4. Settlement (only JWT, no body)
POST /api/v1/off-peak/ticket/:ticket_id/settle
→ { ticket_id, task_id, state:"settled", settled_at } # Idempotent
```

### 7.4 Gateway access decision-making (indicated)

```mermaid
flowchart TD
  R[received idle plan model request] --> A{The task is already in the active loop collection?}
  A -->|Yes: Continuation request of a running task| P[Priority release]
  P --> C{Resource water level allowed?}
  C -->|Yes| OK[admitted, process request]
  C -->|No, extreme case| W1[HTTP 429/3105 + Retry-After]
  A -->|No: The first request for a new task| F{The user's concurrent quota is available and it's FIFO's turn?}
  F -->|Yes| J[Join active loop set] --> OK
  F -->|No| W2[HTTP 429/3105 + Retry-After]
```

### 7.5 Synergism matrix (who does what at all stages of the life cycle)

| Phase                 | Client                                                                                           | Service                                                                                      | Border/failure                                                                                                               |
| --------------------- | ------------------------------------------------------------------------------------------------ | -------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------- |
| Submit                | Check first (go back true only) `POST /ticket`; We'll be able to get the numbers to the library. | Generate ticket and return state/position; The service level is authoritative.               | Query failed/loading disabled; `429/3103 + next_take_at` ♪ Don't let go of me, refresh the avalability                       |
| Batch Sync            | It's a non-final ticket. `POST /ticket/status`; Share timer press nextPollAfter                  | Returns ticket state + position                                                              | Failed 10 seconds index aversion; `not_found` Current Not AutomaticRetake                                                    |
| Launch implementation | `schedulable=1` It's recognized by Scheduler; host `sendPrompt` ACK Back Local markRunning       | First message requests for ready ticket to activate                                          | Messages if `429/3105`, suitable layers to wait; UI still shows running                                                      |
| Running               | Carrying a ticket id per request; Queuing of capacity does not consume normal retesting budget   | Active 3h returns message `400/3106`                                                         | CLI Report ticket_ned, Host failed to record and cancel the original presence for execution, and no new ticket was requested |
| Final                 | Local terminal (for write-offs, see 7.7)D22)                                                     | Release and occupation; Only inactive tickets are no longer counted as numbering for the day | (a) Client crash: service end recovery and distribution over time; Client-Credit `recoverInterrupted` Let's start again.     |
| Permission approval   | None Off-Peak Special status/toggle logic; Continue with the same automatic turn after approval  | No extra ticket action                                                                       | Still using the same idle Action Model; Quota hint not achieved                                                              |

### 7.6 Create snapshots, ticket coarse valves and messages fine valves

There are three different points of view on the current link: avilability only optimizes the creation of interactions. `POST /ticket` It's the creation of authority. ticket `ready` Determines whether scheduler is sent; It's a message. HTTP 429/3105 Decide whether to wait for a single model request.

```mermaid
flowchart TD
  A{"GET /ticket/availability"}
  A -->|"false + next_take_at"| A0["Create button is grayed out; check again at the end"]
  A -->|"Loading/Query failed"| A1["Create entry disabled; waiting for refresh"]
  A -->|"true"| T{"POST /ticket"}
  T -->|"429/3103"| T0["Do not drop task; display error and refresh availability"]
  T -->|"queued"| Q["Batch /ticket/status; waiting for ready"]
  T -->|"ready"| D
  Q -->|"ready"| D["scheduler claim → host sendPrompt ACK<br/>local markRunning"]
  D --> G{"POST /anthropic/v1/messages"}
  G -->|"HTTP 429/3105 + Retry-After"| G0["abort-aware waiting; single time ≤5min<br/>exempt from normal retry budget; still running locally"] --> G
  G -->|"2xx/SSE"| R["loop continue"]
  G -->|"400/3102 or 3106"|
  R -->|"Natural completion"| E["Final state → settle outbox"]
```

** Status shows boundaries**: `running` Yes. `sendPrompt` ACK After writing, predates the messages really through the fine valve. So when the first request was received, 429/3105, the task was also shown to be running, not being given. There is currently no additional "waiting for free resources" that would be durable.

**Landline**: D36 It's... `client/configs.limit.max_tasks/sliding_window` With Local createdAt The count has been deleted. Client only consumes D39 Photos of avalability. The competition between the snapshot and the pick-up `POST /ticket` The 3103 in the back.

** Boundaries (intentionally)**: v1 has no queued timeout/task expiration mechanism, while the task is waiting indefinitely while the load continues, only the export is manually " canceled" or "Pause" (~ immediate ~) D32 Cut. If it becomes common after long hours of service, then a "queue over X-hour alert" notice is added (a notice is not done at this time).

### 7.7 Final write-off (United States dollars)D22)

Purpose: To allow the service** to move tasks out in a timely manner** FIFO Waiting for Queue / Active Loop Gathering, Release & Release & & Queue - Faster and more accurate than Pure Silent Time Recovery. Write-offs are not a costing exercise (free pool based on creation rights) and are accounted for on a purely resource basis.

```http
POST /api/v1/off-peak/ticket/{ticket_id}/settle # No body
→ { ticket_id, task_id, state:"settled", settled_at }
```

```mermaid
sequenceDiagram
  participant H as host (offPeakTaskService)
  participant DB as off_peak_tasks
  participant G as server
  Note over H: The task enters the final state (completed/failed/cancelled)
  H->>G: POST /api/v1/off-peak/ticket/{ticket_id}/settle
  alt success
    G-->>H: 200 acked (idempotent)
    H->>DB: backfill settled_at
    Note over G: Remove from the waiting queue/active collection<br/>Release the user's concurrent quota
  else network / 5xx
    Note over H: No new retry timer is added
    H->>DB: settled_at remains NULL
    H->>G: supplementary report in the next poll cycle (listUnsettledTerminal)
  end
  Note over H,G: Scan the unverified final state once when the host starts;<br/>It is harmless to fail forever - the server silently times out and recycles the information.
```

Client calibration (outbox double-insured):

- ** Trigger**: task at finality by host()offPeakTaskService Report it. Fill it in when it's done. `off_peak_tasks.settled_at`.
- ** Replenishment**: unfilled end-of-life assignments retried in Poll cycle (no new timers added); Scanning once on host startup (`listUnsettledTerminal`).
- **4xx processing**: no release from service, local direct `markSettled`; Network 5xx retains outbox.
- ** Delete risk**: Delete will first best-effort cancel/settle Physically delete; If the settle fails under the network 5xx, removes the outbox base, which cannot be followed up.
- ** Failed background**: undeleted row can be repeated with sync cycle; The silent time recovery of the service is the final loop.

### 7.8 To be aligned (remaining finalized)

Ticket FIFO The final write-off and interface shape have landed. The contractual boundaries still require attention:

1. **429/3105 Back to Supplementary Document `Retry-After`** (Talent confirmed 2026-07-14, v2 design documents not yet listed).
2. ~ ~ ** Exposure ~ `allowed_models` To Client** ~ History Programs Already By 2026-08-22 Provider M3 Replace: Client model members from Built-in `builtin:offpeak-idle-plan`.
3. ** Service internal `take_number.timezone/daily_limit/daily_limits` the operating value** does not send a client; The client cannot be restored on this basis D36 local count. Only use avialbility and 3103.
4. ** Lined up 429. Not to carry `x-should-retry: false`**: Client retry-after Dissolves when the resolution is false Retry-After(spike ④,`failure-inspection.ts:205`).
5. ** Grayscale by account number client/configs Requirement Autoration**: no existing customer is subject to a header, but only to press app_version/platform Distinction (spike 6); If offPeak The greyscale is set by the user and requires the service-end to confirm the semantics and to be supplemented by the client.
6. **`next_poll_after` Unit confirmation**: client achieved by "seconds" (with Retry-After (b) Same as in practice, x 1000 milliseconds; If the service has to send a millisecond, you need to be informed.

Field final name is based on service v2: `X-Coding-Plan-Api-Key` / `X-Off-Peak-Ticket-ID` / `Bearer JWT`; Renumber/restricted movement HTTP 429 (3105 band) Retry-After;3103 Current means only depletion of extraction) not defined `X-OffPeak-Queue` Head.

### 7.9 Client Greyscale Switches (service §11.1 D31)

The portal is exposed** by the existing common configuration interface** and Off Peak Zero requests:

```http
GET /api/v1/client/configs # Authorization is optional; Common Params uses the existing unified header, and there are no new fields.
→ data.configs.offPeak: { "enable_offpeak_task": true }
```

- ** Channel reuse**: pass `account-providerCodingPlanSubscriptionProvider.ts` (a) Reading; Enter Automations/Force refreshing at idle entrances to avoid old TTL Quick and long-term.
- ** Valid opening of judgement**: `enable_offpeak_task === true`; It's not gonna hit the gray. `offPeak` Key, all with false are treated as closed. Model list from Built-in `builtin:offpeak-idle-plan`, a time sheet may not be submitted.
- ** Two layers of exposure**: greyscale level tab/Create buttons/template cards/sidebar groups that are not rendered; Greyscale Opens Non-coding plan ash lock (D29-5)coding plan is available.
- ** Turnover**: only the opening entrance is hidden; Non-final inventory tasks are displayed and run to the end (service-end ticket access is genuine authority), and the absence of stocks is hidden as a whole. The model was moved out of the white list, unpredicted, and it hit. `400/3006` Go fail to handle.
- **Focus boundary**: this configuration only controls exposure and does not contain model static facts or D36..the static `limit`; Create Amount From `/ticket/availability` Quickshot. `POST /ticket` It remains the ultimate basis for access. The server message is still using 3006 for final white list validation.

## 8. Mistake and consistency

| Fault Point                                                                  | Impact                                              | Recovery mechanisms                                                                                                                                                                                                                                                                                          |
| ---------------------------------------------------------------------------- | --------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| Machine sleep/app not opened                                                 | The mission didn't run.                             | Queued retained, resumed and re-engaged (inquiries and distributions)D21), Noskip                                                                                                                                                                                                                            |
| App running exit (task running)                                              | anent loop interrupted                              | (a) Close the confirmation window hint; After restart `recoverInterrupted()` Queued, resume session continue                                                                                                                                                                                                 |
| Scheduler Process Collapse                                                   | I'm not sure if you're going to be able to do that. | `CLAIM_STALE_MS` Overtime recovery (reuse automation zombie recovery mode); Main sided replayable process                                                                                                                                                                                                    |
| Load Target workspaceKey The Local Host window is not available              | Pyramid failed.                                     | Repeat reply Scheduler avoids retry (repeat existing) no-host Path)                                                                                                                                                                                                                                          |
| Grid queues/disconnects                                                      | Request to Suspend                                  | (a) The scalable layer refrains from re-trying and does not fail to set a ceiling; The real network's gone wrong. API Failureed                                                                                                                                                                              |
| `POST /ticket` Failed / watch status failed                                  | No number or no judgement available                 | Failed to take the number of the file and report the error to UI; Synchronization failed 10s index retreating without dispatch and without impact                                                                                                                                                            |
| Clock drifts                                                                 | \_ (no windows to determine)                        | The interviews and access are based on the service-end response and the client does not make local time determinations                                                                                                                                                                                       |
| Multi-equipment Same Account                                                 | The local ceiling is bypassed.                      | Accept D18: Service-level global queues natural lids                                                                                                                                                                                                                                                         |
| Wait.                                                                        | Repeat distributions                                | offPeakTaskId (b) Keys such as calcium; Identification services single-flight; OffPeakRunResult Late to id-back settlement (simulation automation)                                                                                                                                                           |
| Old app-server I don't think so. `offPeakToolEnabled`(D49)                   | Tools are not available for sessions                | `session/create                                                                                                                                                                                                                                                                                              | Resume `compat re-try to omit the field port does not inject tool not registered; Security in Direction (D)fail-closed Users can still be created from Automations Forms |
| The amount of time spent on the creation of the tool / is not eligible (D49) | Single tool call failed                             | Most of them have been separated from the original protocol. `recoverable:false` (a) Stabilization errors, with models being forwarded to users; Do not ask, do not write local amounts, boolean (service 3103)                                                                                              |
| Greyscale Mid-Closed (D49)                                                   | Open session tool not retrieved                     | Do not recycle existing tools; Host creates an entry to recheck the current configuration, disables it and returns offpeak_disabled. Service-end pick-up remains final access authority. Create/restore local session continue to deliver local capabilities flag and verify greyscale when actually created |

## 9. Status of testing and coverage

** Landed single survey/service integration test**: Repo schema/Admitted/recovered/end-of-life guards/History/outbox; Created by Service, Pause/Continue, batch sync, retake, cancel/settle; I'm not sure if I'm going to be able to do that. ticket/status,3103,3105,3102; execution-scoped Selection/Request Auth and Session Separation; Scheduler release settlement; UI store, History, project options, toast and Mobile hide.

** Created in Session()D49 Single measure**: contracts schema (strict rejects unknown keys, permissionMode Four phrases, close your eyes. serverTicketId); core handler (rejected during free time / **Automation wheel** contrario asserted / default and classification translation / port missing configuration Error) and `isOffPeakCreateRestrictedTurn` Three signals; bootstrap port(activeOffPeakTaskId Refusal, non-freezing of titles, joint transmission of judgements) and `buildTurnToolDisallowlist` Two-way assertion; **Content isolation lock for servicees**`OffPeakCreate` No, I'm not. `AUTOMATION_MUTATION_TOOL_NAMES` In addition, the project has been launched to provide a snapshot of the gaps and agreements. UI output resolution, state row and navigation; bootstrap v4 createSession It's... `offPeakToolEnabled` Passage. Total 44 cases. ** Bind Sessions D50 Single measure**: bootstrap port binding guard (unfinal rejection/ terminal release with him/ query failed) fail-closed / `boundSessionId` (b) Translating; repo `create` Write `session_id`,`list` Check tables back to fill out `sessionTitle`, `markRunning` Backfill `conversation_id`; host `resolveOffPeakDispatchKind` Three Branches and `assertBoundSessionDispatchable`(deleted → permanent, running → transient busy). **WDIO E2E(manual-review/pending)**:`conversation-session-offpeak-create.test.ts`(OP-CHAT-01) Overwrite prompt OffPeakCreate into the provider tool GLM-5.2 / Top priority) / Point cards straight up offpeak-edit Retitle Save List Recitation; The same name as Deepseek fixure + case forecast is in place, and the Electron's video output webm is available for acceptance. `conversation-session-offpeak-create-existing-session.test.ts`(OP-CHAT-02 Override an already-existing conversation: start with a round of drop-down discs and a whole machine to restart Electron (process exit barrier) and re-open the sidebar to create a card in the session (v4 recovery cold) so that the editor can rename; It's... `workspace/updateOffPeakToolPolicy` The return lock (failed at "provider request contains OffPeakCreate contract" when sync is missing). The spec joined wdio manual-review Small windows (240/80)opt-out List: Cold Restore History + tool_result triggers auto effect not related to semantics. Neither promote is yet added to the form directory and Docker preset.

**WDIO**: created/managed and administered pre-gate Two specs, registered OP01–OP09 catalog. Coverage matrix still part GUI/Target environment implementation is marked planned/pending.permission/elicitation Continue with a full Active Model (a) the return of the returned land; Desktop E2E Still press matrix's manual review/Turning the record.

## 10. Implementation of landing status

> 2026-07-15 confirm with users that the client side is finished once, without the MR sub-criticization (service end still in contract mock, see process 3); One for each logical unit. Original MR1–MR5 Decline to process number.

1. ** Data base: completed. ** Shared Type, protocol/validation,`off_peak_tasks`, Repo and the test.
2. ** Schedule link: completed. ** Scheduler pick, Main route, host OffPeakRun, interrupted recovery and temporary retreat.
3. **Provider/Paper link: completed. **server client, mock, hidden Built-in Provider Standards execution-scoped Model, batch sync, settle outbox, 429/3105 and 3102.
4. **UI: Designed feedback portal completed and continued. **Automations, creation/editing, cards, History, New task, sidebar, greyscale, avalanbility, keep-awake And i18n.
5. ** Notification/E2E: Partially completed.** completed/failed Notification and two articles WDIO Existing; permission/elicitation Re-use normal session; The real target environment is still pending.
6. ** Created in Session()D49: code, single measure and pending E2E Done.** The protocol approach, CLI Tools and 3-layer turn border, host handler and exposure flag (legacy + v4) createSession Double path, tailcards and idle tab jumps are all on the ground and passed typecheck/lint/Single measurements; WDIO OP-CHAT-01(new session) with OP-CHAT-02(Recovering old session after rebooting) at mock gateway + Back down and pass and record; v4 Cold Recovery Tool Face `workspace/updateOffPeakToolPolicy` Completion. Remaining: E2E promote.
7. **Stand Session Runs (D50): Code and single-detection complete. ** Port binding guards and `boundSessionId`, repo drops on & `sessionTitle` The three branches are sent (detection busy/deleted), card and editing page session titles, chat card tips. OP-CHAT-01 This post is part of our special coverage Global Voices 2011. Sending the end-to-end of the bound session (needs a mock instrument ready later) is not done and is subject to verification.

## 11. Issues of openness (after consolidation)

v1 semantic of mission application D44 Depression: General session to confirm, Off-Peak Convergence remains running, current turn does not cut provider. If approval is to be reopened in the future, the charge must be replaced first. mid-turn Provider handoff contracts and do end-to-end validation, cannot be restored only to status fields and UIs.

** To be confirmed by end of service/intermediate** (see § 7.8): 1,429/3105 Document clear Retry-After;2 in line 429 not to be carried `x-should-retry: false`;3 If the grey scale is to be hit by the account number, client/configs The language of Authorization; ④ `next_poll_after` Units. Internal limit/window Impact only availability/3103, not the client configuration contract.

### Pre-construction code Spike Conclusions and Final Landing

(a) The following retention of the pre-construction investigation, with the wording "new/not available today" having been reworded to final code; They are not lists to be implemented.

**1 Transticket continues to use existing executive controls. ** Life cycle and pending request for authentication packaging by new ticket executionId and renewalId Install. (a) Change the entire attribution of the user message after it is accepted; Started sub angent Current wheel continues with the original model, subsequent callup and resume reading user Sesection. The document application itself is still only approved as a tool and is not considered a user message takeover. The process is restarted without the resumption of these back-office work.

**2 run domain Provider/Model Implementation - D33 No Variables By Provider Refactor M4 shut down.** V4 `sendText` Submission criteria Model Semencing and Minimum `modelExecution`; CLI Through Permanent Representation Registry/ModelFactory Create idle Active Model, dynamic ListAuth only binds the current execution. Run-time Session (a) Temporary running of the free run option; User messages are accepted and updated to the user selection, and the untaken whole option is restored after completion. Select not to last while idle, dynamic material not written CLI record, Session Snapshot, regular Queue or workspace datalog.

**3 Parsing the currently selected Coding Plan Credital - Zen Pressed D40 Landing.** host/services Read the current family and self-contained compliance first, then press standard `account` Access deciphers this implementation material. Provider/Model The static fact is from the current Envirronment Registry; Individual/Team API Key, JWT And dynamics, Header only binds this one. `modelExecution`, do not enter Provider Config, Registry Snapshot or Session Selection. Start Plan, API Key Mode, inconsistent login identity, unselected and incompatible connections are all rejected at the resolver border. Team key solver failed to return the personal package.

D41 New only Task Add "any Coding" to the homepage template Plan Navigator: It reads renderer with provider snapshots id/enabled/systemDisabledReason, do not read or choose API Key. The Navigator takes the above after entering the creation form and submitting, ticket and runtime D40 selected-connection resolver; Unselected provider/connection This shall not be done at any time.

**④ 429/3105 + Retry-After \_ Used provider-aware Branch landed.** `offpeak-retry.ts` Validation first `providerId=builtin:offpeak-idle-plan` And the nudity 429/3105 is mapd to `OffpeakQueued`; generate/stream Runner is only exempt from attempt Bridget, and uses `min(Retry-After ?? 60s, 5min)` It's... abort-aware Wait. stream prohibits re-trying after crossing the visible output boundary.

**⑤ `files_changed` Reuse the task diff - set up (MR4 Take the bots precedent directly. ** Authority source is session `fileChanges` Snapshot (tool-writing, non-guit diff), host field `getTaskSnapshot({taskId,...})` + `buildTaskChangeSummary(snapshot.fileChanges).fileCount`(`taskChangeSummary.ts:80`); bots finish notifications are used in the final form (in the end)`botsService.ts:4875`). Note:** Do not read in host `meta.changeSummary`** (renderer combined cache only); Bash does not account for the changes (relatively less bit status, accepted); off-peak This session is unique to the new session level = run level. `off_peak_tasks.files_changed` Columns Followed MR1 Build it. Final backfill it.

**⑥ `client/configs` Pull - Only preserves the product exposure switch.** `account-providerCodingPlanSubscriptionProvider` Parsing Only `enable_offpeak_task`, UI requests a brush when entering the relevant entrance; Model member changed from Built-in `builtin:offpeak-idle-plan` Provide, model capacity by Effective Model Config parsing. D39 I'm not going to solve it anymore. `limit`. If the service needs to require an account-level greyscale in the future, the Autoration syntax still needs to be independently confirmed.
