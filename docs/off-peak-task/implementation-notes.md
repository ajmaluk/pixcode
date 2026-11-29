# Busy Tasks (Perhaps)Off-Peak Task Statement of achievement

> A map of achievements for defenders. See product calibre and decision-making. `spec.md` / `decisions.md` / `tech-design.md` This is just "Where are the codes and how are the strings?"Paradigm: One-time backstage task under Automations (Automations)D28).

## Look at the whole chain.

```
Create form (OffPeakEditView) ──RPC──▶ IOffPeakTaskService.createTask
                                      │ Take the number POST /ticket (will be logged in only after success)
                                      ▼
                            off_peak_tasks(sqlite, OffPeakTaskRepo)
                                      │ history_deleted_at only controls History visibility
                                      ▲                    │
        offPeakTaskSync polls /ticket/status and writes back schedulable/position │ scheduler tick claims schedulable=1
                                      │                    ▼
                                      │        offpeak-dispatch-request ──▶ main ──▶ host OffPeakRun
                                      │                                              │ createTask/resume + sendPrompt
                                      │                                              │  (idle Selection + modelExecution, D33/M4)
                                      │                                              ▼
                                      │                              agent loop ──▶ idle plan provider
                                      │                                              │  POST /off-peak/anthropic/v1/messages
                                      │                                              ▼
                                      │ Gateway (real/in-process mock)
                                      │ 400/3102 Ticket expired ◀───────────────────────────┘
                                      │ │ host identification tag → handleTicketExpiredDuringRun
                                      └────────┘ Same as task_id, retrieval number → resume, same as session, resume running
                              Final state → markTerminal → settle write-off outbox → system notification
```

## Key documents

| Layer            | Documentation                                                                                         | Duties                                                                                                                                                                           |
| ---------------- | ----------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Type/agreement   | `packages/shared/src/off-peak-types.ts`                                                               | Type of 7D field, error mark constant, `OFF_PEAK_PROVIDER_ID`                                                                                                                    |
|                  | `packages/shared/src/channels.ts` + `validation.ts`                                                   | `OffPeakRun`/`OffPeakRunResult`/`OffPeakSchedulerWakeRequest` The message is correct; V4 `sendText.modelExecution`(D33/M4)                                                       |
| Storage          | `packages/services/src/session/offPeakTaskRepo.ts`                                                    | `off_peak_tasks` DDL + Status machine guards; `history_deleted_at` Compatible migration with local History hide                                                                  |
| Services         | `offPeakServerClient.ts`                                                                              | availability/(a) The numbering/volume status/settlement of the fourth interface; Only once each request was analyzed and injected into Team org/project(messages not going here) |
|                  | `offPeakMockGateway.ts`                                                                               | mock gateway within process `PIXCODE_OFFPEAK_MOCK=1`);`resolveUpstream` Back to full. Back to fixed response.                                                                    |
|                  | `offPeakTaskService.ts`                                                                               | Organization: creation of pick-up numbers/cancellation/Pause-Continue/Delete / Edit/ Delete history + offPeakTaskSync Roundup promotion + write-off + 3102 continue run          |
|                  | `offPeakRuntimeModel.ts`                                                                              | selected Coding Plan Classes with Credit snapshot + One-time ReQuest Auth construction + origin/mock Upstream Resolution                                                         |
|                  | `offPeakTask.ts`                                                                                      | `IOffPeakTaskService` Descriptor (renderer) RPC Faces, to UI, only to expose dissensitisation. Plan support)                                                                     |
| Movement control | `packages/desktop/src/scheduler/index.ts`                                                             | offPeak tick: recognition of schedulable distribution, start recoverInterrupted, Active Counts Report                                                                            |
|                  | `packages/desktop/src/main/desktopCronScheduler.ts` + `index.ts`                                      | Sending route, transmission of results, keep-awake powerSaveBlocker                                                                                                              |
| host             | `packages/desktop/src/host/index.ts`                                                                  | OffPeakRun Process: createTask/resume + idle Selection/`modelExecution` Injecting + Final Relay + 3102 Continue                                                                  |
| Compatible Layer | `apps/pixcode-cli/packages/adapters/src/model/offpeak-retry.ts`                                       | 429/3105 Queue budget exemption unlimited detection + 400/3102 running mark (idle plan programr only)                                                                            |
|                  | `apps/pixcode-cli/.../commands/handlers/session-flow.ts` + `prompt-turn.ts`                           | execution-scoped Selection/Request Auth into Core; Do Not Modify Session Sesection, do not enter normalQueue()D33/M4)                                                            |
| UI               | `packages/ui/src/settings/{AutomationsSection,OffPeakEditView,OffPeakTaskList,OffPeakHistoryTab}.tsx` | III Tab/Local project creation/list card/History/Greyscale and Subscription Gate Control                                                                                         |
|                  | `packages/ui/src/store/offPeakTaskStore.ts`                                                           | zustand store (list/greyscale/CRUD/10s (b) Rounding of inquiries; selected-connection support; Quick-check control line ash and point check)                                     |
|                  | `packages/ui/src/hooks/useOffPeakTaskNotifications.ts`                                                | System notification completed/failed; permission/elicitation The normal session notifys the link.                                                                                |

## Create in Session(s)D49, v2)

```
User session turn ──Model tool_use OffPeakCreate/OffPeakList──▶ core/tool/handlers/off-peak.ts
      │ (offPeakTurn rejects Create; automationTurn releases = combination play D49-3)
      ▼
bootstrap/pixcode-protocol/offpeak-port.ts (activeOffPeakTaskId recursive rejection; no title freeze/no binding check)
      │ requestClient offPeak/create|list
      ▼
services pixcodeAgentService offPeak/* handler (default resolution: yolo / allowed_models last position / highest grade;
      │ model whitelist pre-calibration; workspace closure injection)──▶ OffPeakTaskService.createTask (same as form link)
      ▼
Successful output → ConversationTurnGroup static card at the end of the wheel (moon + title + ranking snapshot + "go to free time task")
      → onOpenAutomationsMain(offPeakTaskId,"idle") → AutomationsSection offpeak- prefix shunt
      → offpeak-edit view (queued/paused editable, running/final state readOnly)
```

| Layer     | Documentation                                                                                                                                                                             | Duties                                                                                                                                                                                      |
| --------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------- |
| contracts | `apps/pixcode-cli/packages/contracts/src/tools/off-peak.ts` + `interfaces/off-peak.port.ts`                                                                                               | Tools Schema()title/prompt And will fill it. permissionMode/model/thoughtLevel Optional) Combined with OffPeakPort                                                                          |
| core      | `core/src/tool/handlers/off-peak.ts`,`runtime/methods/turn-loop-state.ts`(isOffPeakCreateRestrictedTurn + OFF_PEAK_MUTATION_TOOL_NAMES)                                                   | Handler finally rejects the border + turn three signal; Registration gate `includeOffPeak = Boolean(deps.offPeakPort)`                                                                      |
| bootstrap | `pixcode-protocol/offpeak-port.ts`,`server-operations.ts`(offPeakToolEnabled It's just the end of the port. `pixcode-protocol-v4/commands/prompt-turn.ts`(activeOffPeakTaskId + denylist) | Maintenance of protocol bridge and turn identity; flag default injection = fail-closed                                                                                                      |
| services  | `pixcodeAgentService.ts`(offPeak/create                                                                                                                                                   | list handler, offPeakToolEnabled Photo by @compat, CC BY-NC-SA 2.0. `automationToolPolicy.ts`(OFF_PEAK_MUTATION_TOOL_NAMES Independent constant, `node.ts`(Previous quote holder injection) | host profile; ** OffPeakCreate Never mix AUTOMATION_MUTATION_TOOL_NAMES any copy** |
| host      | `packages/desktop/src/host/index.ts` Pie-Pee. `toolDenylist: ["CronCreate","OffPeakCreate"]`                                                                                              | D45+D49-2 Symmetrical primary location                                                                                                                                                      |
| UI        | `ui/src/ToolCallBlocks/renderers/offpeak-create.tsx`,`v4/ConversationTurnGroup.tsx`(resolveOffPeakTurnCards),`settings/AutomationsSection.tsx`(resolveOffPeakDetailNavigation)            | Static wheel tailcards and idle tab editor jump                                                                                                                                             |

## Fee boundary (%2)D33 It's the easiest way to step on a pit.

idle plan uses hidden Built-in Provider And standards Model The enforcement chain, Session The security is always the user's own:

- Create session before first sent `workspace/readState(preferWorkspaceDefaults=true)` Read workspace default view, press `defaultModel` → `lastUsed` → `settings.model.current` Quickshot complete. `providerId/modelId` ♪ And it's visible to ♪ `createTask`; Prohibits reading active session models and returning to the OffPeak layer `available[0]` or the first entry of the dictionary for the dictionaries of provider registry. The old catalog's current by normal `session/create` Co-source Bootstrap generation. OffPeak Form Model is still used only for the idle plan turn.
- Pie. `sendPrompt` With precision idle Model Semencing and Minimum `modelExecution`; Registry/ModelFactory Create active of the current Loop Model Request Auth only bound this execution.
- Zero sustainability: no writing Session Selection, Config, Registry View, CLI Queue, record, workspace datalog, and no output. modelChange Announcements.
- Result: Run session final chat, busy plug-in with your own normal submission after the current turn mission Session The security creates a user model. There is no back-to-back time series.
- Permission Boundaries (Permission)D44: Confirm that only ordinary sessions, Off-Peak while holding `running`; If approval/rejection occurs, the same idle action is still used in the current automatic turn Model. does not exist Off-Peak Special Review status, repeated notification or "continue to use your own package quota" hint. Retention of the old library `awaiting_approval` Moves to running when the value is initialized.

Send error-recoverable diversion: missing user model, missing idle plan model, missing JWT/Coding Plan Key is `permanent`, scheduler directs the task to `failed` and ceases to turn away, Network, Agent Unknown errors like life cycle `transient`. Reason for fixation: The definitive configuration error does not heal, while the old logic is consuming the ready ticket and allowing UI to display "Wating for durable benefit."

## Coding Plan Navigation, support and credential border (%2)D40/D41)

```text
settings selected family/mode/key
              |
              v
exact connection classifier ──> registry/Team runtime-key helper
              |
              v
OffPeakCredentialSnapshot { metadata, jwt, codingPlanApiKey }
       |                 |                         |
       v                 v                         v
UI desensitization support ticket four interface request header modelExecution.requestAuth
```

- Support for: PixCode Coding PlanI'm not sure I'm going to be able to do that. Plan, account program Team connection.
- Rejected: Start Plan, API Key Mode, Unselected, Active Outlook does not match the selected family, disabled/stale Connection, missing JWT or parsing selection/Login identity change.
- A single request for ticket channel will be resolved only once snapshot; availability/take/status/settle Use the same resourcer as the host automatically turn. Team Connection Exists through Provider registry runtime-key Program `${apiKey}.${secretKey}`, does not allow self-screts or failure to turn back a person key.
- UI doesn't read secrets. New Task Homepage template only from existing profiler id/enabled/systemDisabledReason, determine whether or not to hold any of the Coding Plan; A draft is allowed to be brought to the form when there is a package but no choice is made. Organisations Create entry and file forms Save and verify dissensitivity family/mode/selected Key corresponds to metada; They do not scan or automatically select other vouchers because the home page navigation is relaxed.

## Local Presentation / Concord

```bash
PIXCODE_OFFPEAK_MOCK=1 mise run dev:desktop # In-process mock gateway lights up the whole process
# Adjustable timing (use a small value to demonstrate 3h continuation):
PIXCODE_OFFPEAK_MOCK_READY_DELAY_MS=3000 PIXCODE_OFFPEAK_MOCK_ACTIVE_MS=30000 \
PIXCODE_OFFPEAK_MOCK_QUEUE_429_COUNT=2 ...
```

mock mode greyscale forced on (`resolveOffPeakClientConfig`),`resolveUpstream` Represented Current only Plan; This conneaction does not return a fixed response when available and does not scan other caches provider. Link to real service: delete `PIXCODE_OFFPEAK_MOCK` I'm leaving. pixcode API origin.

UI accepts the local workspace opened by the current window as the project candidate. Cell phone. `/remote` Not exposed. Desktop Remote Workspace Unexposed Idle-time. Do not supplement the task protocol for the selection of remote items `remoteSessionId` This new capacity is clearly limited to the local area.

## Service End to Alignment (Pilot)tech-design §7.8)

429/3105 Supplement Retry-After Document, take range real value, line up 429. Do not move `x-should-retry:false` The gray scale by account number. client/configs We need to take Authorize, `next_poll_after` Unit (customer-by-sec).

## Test

- Single measure:`packages/services/test/offPeak*.test.ts`(repo/service/client+gateway/gray config),`apps/pixcode-cli/packages/adapters/tests/offpeak-retry.test.ts`,`apps/pixcode-cli/packages/bootstrap/tests/offpeak-turn-model-overlay.test.ts`
- End-to-end integration: `packages/services/test/offPeakE2eIntegration.test.ts`♪ The whole chain runs real fast, cover ♪ OP02/04/07 Service level mechanisms)
- WDIO GUI E2E(OP01-06: coverage matrix registered as planned, dependent on desktop build
