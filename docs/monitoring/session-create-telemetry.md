# Session Create business site

## caliber

`session_create` Pass. `/api/v1/event/report` A statistical user draft or automated actually created and first accepted official session. Group / Project clicks to determine the source only; The default empty direct input source is `session`. Preheat `createSession`, repeats new points, does not send drafts, opens history, next rounds, fork, subagent, auto-renewal already existing sessions are not included. (a) A first general entry or a valid Goal command, after acceptance of the report; Failure to report. Automation only actual new Session And the first one. sendPrompt Accepted to count, without waiting for message_complement.

```text
Group / Project / Default Session is empty
    ->Draft source (frozen before first release)
    -> Warm up session or fallback createSession
    -> First input accepted
    -> session_create (remove duplication by workspace identity + session)

Desktop IPlatformService -> IPC -> TelemetryCore -> /event/report
Mobile IPlatformService -> Paired relay app payload -> Desktop Main -> TelemetryCore
Automation Host New + First Release accepted -> Strict telemetry message -> Desktop Main -> TelemetryCore
```

Event Fixed `element_name=session_create`,`event_region=app`,`event_type=result` Top Level `talk_id` To create session ID, `message_id` Always fill out the first coded ID entered as accepted, with the wheel message_completion.message_id Unanimously. Public user/device/version/marketing Fields follow TelemetryCore.

| field          | Value                                                                                              |
| -------------- | -------------------------------------------------------------------------------------------------- |
| create_source  | `group` / `project` / `session` / `automation_idle` / `automation_scheduled`                       |
| client_kind    | `desktop` / `mobile` / `web`; Mobile means Web remote control entrance, without UA guessing device |
| workspace_kind | `local` / `remote`                                                                                 |
| remote_kind    | `ssh` / `wsl` / `docker` / `server` / Empty String                                                 |

Workspace type reuse conversion remoteSessionId Any non-empty is remote; remote_kind by `parseRemoteWorkspaceIdentity` Rip, unknown retention remote. Identity isolation. `workspaceIdentity?.trim() || workspacePath`, do not report the path, the original language or the remote address.

The sidebar project is currently a workspace group, and there is no independent DID. CLI The session table. `project_id` It does exist, but... `projectIdFromDirectory` Only lowercases, replaces, intercepts 80 characters; It is not an opaque ID, nor does it distinguish between remote hosts of the path and may collide. V4 Create ACK Not exposed. Tab ID is UI Identity, Coding Plan It's... projectId It is a billing item, and neither is the field. No new/false project_id; Project-level statistics require first definition of a stable identity contract in a long-term, long-range isolation.

## Automation and contracts, etc. (2026-09-15 supplementary)

- Create_source extension `automation_idle` / `automation_scheduled`.♪ When I'm free ♪ `init` Take it into account. `bound-first-run` / `resume` Not included; The only time left was unheard. `targetTaskId`, actual call createTask the branch is accounted for. Could not close temporary folder:%s
- Auto-trigger attribution is determined by the current Post distribution function; sendPrompt Accepted was then forwarded through a strict Host Main incident. Main, check/relay only, not maintained Session (a) Status; UI does not subscribe to supplements.
- Automation clit_kind is the tasktop (implementing the host) and does not reverse which device created the task configuration. Host context using the running environment timezone/locale, screenResolution Leave room, don't falsify the size of the screen.
- TelemetryCore is the session_create press `[version namespace, user_id, talk_id]` It's... SHA-256 Previous 128 bits to generate UIDv8 format events_id. Session ID itself is global UUID; Source/device does not participate in key, same user and Session Cross-reporting, re-testing and Core reconstruction remain the same ID. Other incidents are still random UUID.
- (a) Enter_id for consumption, etc.; This warehouse does not contain the production receiving end to be re-introduced and does not declare the end to end exactly-once. The network failed to retry the existing boundary and did not include a persistent sending queue. Reported after accepted, without relying on completed events; Message_id uses the initial input command identity, which is available at the time of receipt, not Assistant row ID.
- No change in schedule, owner/lease, CLI Recover borders with admission or desktop contact/ cell phone.
- Test: When the real distribution function overwhelms idle time init/Tied/resumed, cron created/ bounded, initial rejected/ hung-up; Host schema/Message transmission, retest_id and multiple case stability; Desktop E2E Validate final event_id.

## Boundary

The only factual source for message_id is the input command: UI Normal/Photo/Goal Started ACK.commandId, createSession(firstInput Use this creation command ACK.commandId; Empty createSession Use when restarting later sendText/Goal It's... commandId, an empty creation command cannot be misused. User confirmed to resume re-issuance ACK It's... commandId. Automation of actual usage sendPrompt It's... traceId(cron with runId, Init is task.traceId). Strict forwarding of mobile phones and host's schema requires non-empty messageId; Do not add another set of IDs, do not backcheck messages. Could not close temporary folder: Session , do not add message_id to the creation event key.

```text
First command ID -> accepted ACK -> session_create.message_id
          \->Subsequent completion fact -> message_completion.message_id (same value)
```

User drafts are launched UI reports, automating new post-host reports; Disktop does not relay from a mobile phone/desktop subscription. Cell phones are only passing through the strict schema of the event, not using the rest of it. desktop-only Conversion event. Main does not save session, Queue, own or re-start business; Use an existing pair of connections with TelemetryCore. Desktop continuous and Mobile replayable Command, snapshot, and no change in behavior. workspaceIdentity/remoteSessionId Continue with the original attachment.

Retain the current Renderer with the latest 4096 workspace/session Grouping, overwrite the creation of echoes/multi-pane; No claim of breach or loss. ACK scene exactly-once. Buried as a sideline, without blocking navigation, sending or turning a failure into a failure of creation.

## Authentication

- Single measure: three sources; local/SSH/WSL/Docker/server/Unknown effect; mobile+SSH; Only repeat calls once, separate from the path at a remote end; None project_id/Path leak.
- Single measurement: setting/repositioning of draft sources; Cell phone schema rejects other events/excessive fields; Host forwards.
- Pending E2E: Preheating zero events, launching of an article with talk_id, renewal and re-opening of history without any increase; Group/Project Source is verified by the real UI creation portal.
- `pnpm typecheck`,`pnpm lint`,`pnpm --filter @pixcode/desktop typecheck:e2e`.

### 2026-09-15 Authentication records

- macOS Electron + case-local Model Playback Through: Project / Group / Start three direct after refreshing `/event/report` The request, pre-heat zero reporting, renewal and re-opening of history do not overlap. Run:`desktop-e2e-20260915062832206-p33122-e75382b73612e1b7`.
- The whole-port type check, E2E Type check, Lint (0 errors), structural check passed.
- 8 Related Single Documents 173 adopted, including Goal accepted/rejected And the failure to report is isolated.
- Cell phones are being used to transmit the message, which is covered by a single test. Cell phones live. SSH/WSL/Docker Real and Windows/Linux UI Not accepted, not counted as cross-platform E2E Adopted.
- Full-time coverage not passed: baseline available D19/I74/I75 Quoted errors, statistics and three generated documents expired; This time, sending fixure metada is 0 reprojected.
- E2E Maintaining pending, unassisted review/promotion.

### Automation and additional authentication of events_id

- A total of 137 relevant single documents were adopted; typecheck, E2E typecheck, lint (43 active, 0 error)architecture: check(0 universe) adopted.
- Create and eventually UIDv8 event_id E2E Adopted: `desktop-e2e-20260915070847887-p40115-4254803e37acd6f0` . The example of the creation event is used.
- Time job UI to run as soon as new, Host Main `/event/report` Full link. E2E Adopted: `desktop-e2e-20260915071458180-p44110-b9e884f38651cbd9`(b) The sources of the claim are confirmed by the source \_scheduled, talk_id and stability \_id; Two examples of fixture check passed.
- Time for free time init/Tied/relayed, cron targetTaskId Additional, initial failed/waiting for quarantine of the production distribution function Test; Not counted as idle hours/distant end/cell phone live E2E. Production receiving end of events_id to re-validate unverified.
- The whole warehouse typecheck will export the Post compiler, and cannot be packed/run in parallel with Electron; This is the final automation. E2E Rebuild running after typecheck is finished. account mock visible isolation, table single visible selection case playback model.

### Message_id Supplemental Authentication

- A total of 110 relevant single-detection documents were adopted, including normal/preheat/Goal, empty created post-issuance, confirmation of re-issuance, free time/time start-up ID, mobile phone/host must fill in schema and forward; event_id does not change with message_id.
- Third entrance. E2E Adopted:`desktop-e2e-20260915072807214-p50394-fa16c0175fef4bc5`. (i) The creation and completion of events is confirmed on a round-by-round basis as the message_id; The Group asserted that it was done before the refreshing, and that it was not consistent to miscalculate an uncompleted step as ID.
- Time job E2E Adopted:`desktop-e2e-20260915072551534-p48619-f5fdee3f954ae066` It's... automation-run-title-stable Example, final HTTP Two events message_id with runId Unanimously.
- typecheck, E2E typecheck, Lint (43 warnings, 0 errors), structural check passed. Two fixure check through. Cell phones and remote live machine verifications were maintained in the previous section and no new live machine coverage was claimed.
