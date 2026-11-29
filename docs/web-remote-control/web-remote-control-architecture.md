# Web Remote Control Overview and External Relay Architecture

This is a description of what is currently being effectively achieved. Relay, window control sock, Bridge token, HTTP bootstrap API Removed, no longer as a compatible path.

## Product overview

A cell phone Web remote control allows users to access the workspace and jobs that have been opened by the target desktop window in the browser. Desktop application for actual services and Agent Runtime, mobile phone access to the same host workspace page through outside play; Cellular page does not start independent Host or Agent Relay is only responsible for profiling, twinning, heartbeats, and transmissible news.

### Use process and page

1. Opens the Web Remote Control dialogue box on the desktop, initiates remote control and obtains a two-dimensional code or link; The mobile browser opens the link and completes the match.
2. The narrow screen first scan is entered by default on the first page of the task: the first page is shared with the desktop in the sidebar of the item and tasks can be viewed by item or cross-project time line; Relay V2 connects with the top of the sidebar ("new task") showing the current computer line, with the whole line click " Toggle Devices ". The initial task carried by a 2D code is used to select and locate, and does not jump directly into the chat page.
3. Click on a task to enter a chat; A new task entry for a project or a global task entry enters the corresponding draft page. Cross-workspace operations switch to Bridge and then access target workspace services. Cellular header returns directly to the first page and maintains the selected task; Refreshs the front page or chat page by current history entry.
4. The selected workspace and tasks of the cell phone are independent of the desktop selection and do not allow desktop switching tab/task.
5. Restore the connection when the network is restored or the page returns to the front desk and resynchronizes the task according to the replayable protocol; Disconnected remote workspaces can trigger a reconnection process from the first page and cannot open or create a new task before the connection is successful.

The narrow screen uses a separate home page/ chat two pages shell, where the chat content is reused with the existing V4 session component. Widescreen remote control uses a sidebar layout, and the task list is also from desktop synchronized cross-working-area indexes. Mobile theme uses the browser ' s local preferences and is independent of the desktop theme; Use default when no local preferences `pixcode-dark`.

### Capacity and boundaries

- You can browse the existing workspaces and tasks in the target window, open sessions, send inputs, create new jobs, and handle permissions and interactive requests in sessions.
- A remote workspace reuse desktop is connected to a service scope; Reconnect the first page to restore the existing workspace without providing a new cell phone SSH/WSL/Docker Connects or manages the entry to other desktop window working areas.
- The same task is still executed by an established runtime owner. Desktop Use `desktop-continuous` The cell phone is working. `web-remote-replayable`; The return of the cell phone will not change the desktop main link.
- Cellular services and tool capacity attachment/capability binds not to automatically acquire all desktop capabilities by reusing the desktop UI. Terminal exposure boundary is described below as "starting call border with Office" XSS Relationships".

```text
Mobile browser (independent selection state, replayable)
  -> External relay (transparent transmission)
  -> Desktop main (attachment scheduling and RPC bridging)
  -> The target window shares the workspace scope of the Host -> The same task runtime owner
                          ^
Desktop renderer (continuous)─┘
```

### Theme Navigator

| Contents                                        | Documentation                                                               |
| ----------------------------------------------- | --------------------------------------------------------------------------- |
| Phone home page, chat, new task and page status | [Cellular Job Home Page](./mobile-task-home-design.md)                      |
| Cellular task timelines and sorting             | [Move the task time line](../ui/web-remote-control-mobile-task-timeline.md) |
| Widescreen tasklist, search and archive         | [\_Other Organiser](./wide-screen-task-list.md)                             |
| Cellular Theme and Browser Surface              | [Theme Control](./mobile-theme-control.md)                                  |
| Remote Workspace Disconnect and Reconnect       | [Reconnection of workspaces](./mobile-remote-workspace-reconnect.md)        |
| Resume real time sync, snapshot and gap         | [Synchronising folder](./task-realtime-sync.md)                             |
| Enter admission, queue and cross-command route  | [Task command queue](../web-remote-control-task-command-queue.md)           |
| V4 Static Resource Release                      | [V4 Deployment](./remote-v4-static-deployment.md)                           |
| Independent Oouth Login Entry                   | [Web Remote Login](./web-remote-login.md)                                   |

Current technological realization is described below;[Minimal Runaway Planning](./web-remote-control-minimal-plan.md) Only as a historical record, the warehouse contains replays, dedicated mobile host and old connection commands that do not apply to the current link.

## Access.

Desktop and mobile web use the current endpoint origin Relay V2 entrance; HTTPS Correspond WSS, HTTP WS:

```bash
production/default: wss://pixcode.uthakkan.in/api/v1/remote/ws2
test endpoint:       wss://pixcode.uthakkan.in/api/v1/remote/ws2
local/custom:        ws://localhost:3030/api/v1/remote/ws2
```

`PIXCODE_WEB_REMOTE_CONTROL_RELAY_WS_URL` The highest priority of the desktop replaying is still debugged, which must point to the V2 entrance. I don't know if I'm going to be able to cover it. localhost/custom Endpoint also extrapolates replay from their own origin. Current Desktop Version Generation `/remote/v4` Two-dimensional code; `PIXCODE_WEB_REMOTE_CONTROL_URL` for visible debug coverage.

When developing, you can point your cell phone page to the local web:

```bash
PIXCODE_WEB_REMOTE_CONTROL_URL=http://localhost:5173/remote/v4 \
pnpm dev:web-remote-control
```

## Static deployment

V2 Page Passes Only OSS Multi-version flow lines are published without entry variables. Manually running on mainstream water lines `upload:remote:test`,`upload:remote:prod` Or each other. `:latest` job; Environment, version selection sources and production constraints [OSS Multi-version deployment](./remote-v4-static-deployment.md#gitlab-ci-TESTS AND PRODUCTION-OSS-MULTI-VERSION PRODUCTS).

```text
Select commit/tag → build /remote/v4/<version>/ resources by app version
              → prepare verification environment and manifest → OSS version directory
              → The gateway selects index by app_version and static resources by directory.
```

Page router fixed to `/remote/v4`. Old `/remote`,`/remote/v3`,`/remote/v4` Docker single-version deployment frozen in the last V1 mirror; The warehouse has been removed from the corresponding build-up, push-off, validation entrance and must not cover the old deployment. `/remote/__test__` The independent testing chain continues to be maintained in the manner in which it is used.[Static Deployment Document](./remote-v4-static-deployment.md).

OSS Version selection, environmental isolation, latest rule, gateway route and acceptance[Multi-version deployment](./remote-v4-static-deployment.md). It must be done before it's released. [Relay V2 External Dependence and Real Machine Acceptance](./relay-v2-pairing.md#external-dependency-and-order-of-issuance-07).

## Transport

Desktop data use [Relay V2 Matching Status Machine](./relay-v2-pairing.md#desktop-life-cycle-03): main with current account number JWT Lazy registration device, one-time application before each connection `/api/v1/remote/ws2?token&mid`. Do Not Send X-Device-ID;`auth_init` Carrying Only SID, meta and seconds clit_ts.

V2 Heart beats 4-6 seconds per round re-sampled SID 15 seconds of independence. ACK Watchdog is judged to be missing. Network 5xx index retreated, with the first reconnecting connection waiting at random for 0-1.5 seconds (lower than 3 seconds for desktop break-up), 401 stopped and reported auth-required, KICKED Only one 2-5 seconds delay is allowed in 60 seconds. 2D code is `/remote/v4?app_version=<ver>&sid=<sid>&mid=<mid>&name=<hostname>`, not hash/t or JWT/token. Cell phones also use V2 token/auth_init, the shared layer only exports the V2 play contract.

Relay is only responsible for authentication, matchmaking, heartbeats and... data.payload Passthrough, do not parse task, session, workspace or rpc-frame Internal operations. -Main workspaceKey Hangs the phone to the already Windows Host, desktop continuous and mobile phone available owner and restores the border.

## App Payload

`data.payload` Use `pixcode_type` Distinguishing business messages:

- `bootstrap-request` / `bootstrap-response`
- `workspace-list-request` / `workspace-list-response` / `workspace-list-updated`
- `workspace-bridge-open` / `workspace-bridge-ready` / `workspace-bridge-error`
- `platform-request` / `platform-response`
- `mobile-view-state-update`
- `rpc-frame` / `rpc-frame-ack`(transport-only; Relay does not solve)
- `app-error`

04D-3 \_Other Organiser main/mobile Web uses shared energy simultaneously; Global app parser Formal acceptance of new state fragment/ACK, and remove the legacy single lanch. Raw Channel message cannot do base64 directly and then plug in single `rpc-frame`, and cut it in. `messageSeq/fragmentIndex/fragmentCount/messageBytes/CRC32` (a) Physical films; Every piece of the chain ends `{type:"data",payload,client_ts,server_ts}` Uncompressed JSON Must not exceed 1 MiB. Single logical Raw message upper limit 16MiB/ 64, receiving side only statusing a message and delivering atom once after full validation. `rpc-frame-ack` It's a raw transport cumulate. ACK Not command. ACK, does not carry the business facts.

Transport status symmetrical of the description bridge-scoped : TX to retain the entire batch before sending the first piece and press the final JSON Bytes Maintenance `1 MiB / 256 KiB` flow edge,`32 MiB / 45s` Replay border; RX queue full assembly and sync Channel sequence successfully ACK. ACK Priority flush. Same Bridge, every time. send-ready It's all over again. ACK Watch, including local WebSocket, unmodified but re-confirmed heart rate. `matched` It's... `same-socket` (a) scenes; The endendper may have changed and cannot be considered a delivery certificate. Replay existing immutable bat without updating its renewed age; New Bridge, triminal value or dissose emptys old transfer status. Queued ACK 45s deadline, followed by higher cumulate ACK Replace value only without refreshing the page. These states do not contain task/session/topic/command Fact. desktop/web Only immutable final outer for payload JSON, adapter's meter is the same as the actual send serializer/cache; Same bytes as Bridge replay. raw frame/ACK Do not enter the normal 50 items of dsktop main Both ends in `JSON.parse` Press forward uncompressed UTF-8 `<=1 MiB` Hardlocks, compression switch does not affect admission; Permanent oversize and temporary unaviable diversion, Raw fault triggers only once. Only universal cross-end `bridge-degraded: rpc-transport-fault`, typed reasonCode Staying at the end of the security log.

### Re-discharge capacity of legitimate big news (2026-10-27)

Resize Defaults Harmonized with Configure Hard Maximums by `2 * maxMessageBytes` extrapolation, currently 32 MiB. Original 8MiB measured by encoded whole shell, 6MiB original messages passed Base64 and JSON The code is overstretched; It's with a single raw RPC 16 MiB allowed contract conflicts. 16 MiB message encoded batches of about 21.35 MiB, 32 MiB can accommodate the batch and the original 8 MiB excess. The caller can still display a lower cache budget. The value is the unrecognized byte limit for each Bridge, each direction, and is not equal to the actual maximum memory of the process.

```text
Original: Legal large RPC → The whole batch of encoding exceeds 8 MiB → Bridge failure → Web hangs and reads repeatedly
Now: Legally large RPC → batch reserved within 32 MiB budget → sent in fragments → atomic delivery → ACK release
```

The capacity of the owner remains sared anowled rather; DesktopMain only forwards, Web continues to use replayable. Message 16 MiB, Physical Frame 1 MiB, Flow Control High and Low Level, 45s Deadline, Reloading and Existing Recovery Strategies remain unchanged. Over the single message ceiling or the continuing backlog over the cache budget is still handled according to the established terminus; This time you do not claim to resolve these entries, load and cross-bridge and recycle, and you do not introduce new pages or segments. ACK or re-test the semantics manually.

I'll take it from here. MRL01/MRL02: Real Web Page Read Synthesis 8MiB RPC Only once will the response be mounted; Real adapter covers 6/8/16 MiB, spare time, ACK Re-play after loss, temporarily non-issuance, identity isolation, hard ceiling and deadline. Candidates: `pnpm exec tsx packages/web/test/e2e/remote-control/transport/manual-review/pending/remote-large-rpc.mjs`.

`mobile-view-state-update` Except... `activeWorkspaceKey`,`activeTaskId`,`updatedAt` I can carry it. `deviceInfo`. This field is collected from the cellular browser end and contains only controlled information that the browser can secure: `platform/version/name`, `userAgent`♪ Language, `navigator.platform` I'm not sure what I'm talking about, but I'm not sure if I'm going to do it. Only keep it in the current window runtime, by `getWebRemoteControlStatus()` (a) Exposure to the desktop end; It does not participate in workspace determination, session binding, cache key or relay matching.

Desktop and Mobile copy play `data.payload` We have to go after that. `parseWebRemoteControlAppPayload()`. Invalid payload records security metadata only, not original JSON.

`workspace-list-updated` Only used for desktop renderer passed `syncWebRemoteControlTasks` / `syncWebRemoteControlWorkspaces` When you sync the new snapshot, you'll have the same one. `WebRemoteControlWorkspaceListResult` Push to a connected cell phone. It does not change the role of relay and desktopmain: relay is still only passing through `data.payload`, desktopmain still only group and forward renderer synchronized workspace/task Index, not held PixCode task, sstream, queue or snapshot business state.

`bridge-degraded` It's not normal to throw. Desktop Main reserves a non-business transaction match: Save transactional session or raw transfer default immediately after release and replay again paired/send-ready Back-to-back until new `workspace-bridge-ready` After success, clear. It's just a reliable feed on the connection. task/session/queue/snapshot The fact went down to the main. Mobile, use the new one when you get it. `bridgeSessionId + bridgeGeneration + recoveryId` Reconstruction; Only 1 will be allowed after the initial reconstruction failed s/2s/5s Continues to be avoided. Try, same search flight holds `recoveryId`, every time you use a new Bridge extension. (b) The budget should be cleared after a successful time; The budget must be exhausted before the old Bridge program and service registration becomes clear. `connection-recovery-timeout` Nonactivated finality and provide a full page retry triggered by the user. Can't continue showing old degraded Bridges as active, or by relay/main Saves business status to cover up recovery failure.

### Bridge, service and on the way. RPC Closure (2026-10-27)

When web uses remote workspace attachment, the feedback is still from the control side Windows Host `feedback` Services processing, reuse of equipment identification, account number and diagnostic log; No transfer can be made to Source or the registration time is out because the remote collection does not have the channel. The service attribution for local workspaces and desktops remains unchanged.

Web has a session where the Gen UI status read before sending is also at the control end of Windows Host. Cell phone, contact, exposure only. `gen-ui.listState`, retain scope parameters; (c) Opens Sandbox, file reading, status writing or other unread method. Regular return empty list without widget, not using Unknown Channel time detection capability.

Acknowleded play adapter is the only owner of a single Bridge life cycle. First time triminal deleted or dispossess must cancel the Bridge simultaneously RPC (a) Clint, including pending requests from Initialize; The request was refused immediately and the late return package was not allowed to complete the old request. Short breakline, hang up and same Bridge ACK Replay doesn't end clit. Web Service Connects to Consumption Life Cycle Signals; Do not add a new business timer, retest a queue or automatically reissue the command.

```text
Send → Composer claim → RPC before sending → Command registration → CLI admission
                         │
Bridge terminates → RPC client closes → Request rejects → Existing failure handling restores original draft
Registered command ─────────────────────────────→ Existing query/snapshot reconciliation
```

The root is the old Bridge, only release transmissions, emit, not refuse to travel. RPC; Drafts that were hidden and permanently empty before sending cannot therefore enter failed recovery. The repair does not change the trigger condition for the Bridge downgrade, the reconnect frequency, the root key or the Queue semantic. Yeah. `ZCT-2114921598023585792` Only the above code boundaries are confirmed and the full 5 seconds of the historical site is not determined as time-consuming or a new trigger source.

Receiving and Inspection MRS01–MRS04: Real Web Entry with Host Attachment assembly, controlled relay/Operations services, covering local/remote feedback attribution, texting context reading, end-of-bridge versus late return package, desktop continuous. Keep the candidate standing; Entity mobile phone, production replay and real SSH The network is not the coverage of the browser's boundary examples.

### Resume background and original task navigation

Relay `matched` Proof of restoration of the twin roads only, and no proof that the old workspace Bridge still exists. Backstage pages may be discarded `bridge-degraded`; Desktop must be available every time send-ready(includes same-socket Heart beats) re-enact the current invalidation match, until the new idity bridge-open Take over. Continue to use the existing heartbeat and do not add any additional questions to resume the round. Web perform only one degraded conversion to the same active Bridge by Raw adapter `onDegraded` Access to the only flight; Repeat notice not to be reset recoveryId, Bridge extension or re-trying budget, the old Bridge circular shall not affect the new Bridge. (b) The uncertified, old socket and normal business frames receiving door restrictions remain unchanged; Row frame access for the same valid pair during hangup ACK See the rules. [Relay V2 spec](./relay-v2-pairing.md#First time entry and recovery of mobile phone 05).

Hard Recover Retention workspaceKey/taskId. When the phone is only open, release the short life cycle of the item, after which the original item may not be derived from the desktop tabs bootstrap.workspaces Medium; This does not mean that the mandate has lapsed. It's clear. taskId The missing target must follow the existing pattern. `taskHostId + taskId + workspaceKey` . The host task rechecks the directory with the current remote session, which is not selected silently. The main window process does not add a project directory cache or does not add a project directory cache mobileViewState Consider it a credible catalogue. (a) Processes at established failure/retest borders when the task does not exist, does not match identity or is out of line with Host; The navigational position is updated only after the new Bridge has been successfully created. Long-range candidates that have been clearly disconnected continue to have the synonym of disconnection. None taskId The drafts do not enter the mission navigator and do not pretend to be a permanent task.

The semantics of the above reservation apply only to carrying `preferredWorkspaceKey` The hard recovery. First load, whole page refreshing and error page Retry still using the initial workspace selection rule: select the first workspace that is available for writing when the old navigation target is absent or not able to break; Enter only when there is no candidate for Bridge home-only. The cold start can't just be expired. `mobileViewState` / `initialViewState` Launch the Host task navigator for absentee targets.

```text
Desktop invalidation latch → each send-ready reissue → Web first degraded → single recovery flight
                                Duplicate notification ─────────→ No duplicate recovery
Original workspace/task → absent in bootstrap → Host verified by task identity → new bridge → original task snapshot
                                             Verification failed → clear failure, do not jump to default
Cold start / full page refresh → initial selector → old target absent or offline → first bridgeable workspace
```

Return requirement: After the first notice of failure has been lost, same-socket Restoring no longer waits extra 45 seconds; (b) Repeat the notice of expiry does not extend the budget for the re-testing; Local/remote missions on cell phones only remain identified and verification failed workspace/Host; The wide narrow screen controlled frame and the real backstage are restored. After displaying the completed content and keeping the original task, desktop connection continues to be properly completed. Candidates E2E Yes. MRO04- Hold on.

## Desktop Main

`packages/desktop/src/main/webRemoteControlManager.ts` Responsible for:

1. Through independence `WebRemoteControlDeviceTransport` Connect V2 play, shake hands, reconnect and see heart beats. [Desktop Life Cycle](./relay-v2-pairing.md#desktop-life-cycle-03)
2. Main call registration/token interface directly through Node Fetch; `webRemoteControlRelayV2Device` Save non-sensitive `{deviceSid, userId, endpointOrigin}`, V1 sid/passHash Clear on first migration without writing new CD
3. Based on `workspaceKey = workspaceIdentity?.trim() || workspacePath` Match Workspace
4. Create a new version for the current mobile Bridge `MessagePort` attachment
5. ♪ With a shared Acknowledter `MessagePortProtocol` It's... RPC message encoded into bounds `rpc-frame` Fragments and consumption of cumulate ACK
6. Do not parse PixCode task business semantics, do not participate in the sync logic of task stream, permission or workspace task list

### Enable recovery after desktop application restart

(a) The desktop end interprets "Whether or not to last open Web remote control" as the user's enabler's intent: to record the final target after a remote start; User clears the record after explicitly clicking to stop. Window destruction and application exit will release the run-off transport/attachment, renderer reload to continue the re-entry window level runtime; None of these life cycle events can be rewritten to be closed. This will be restored after normal or accidental exit, and will not be reopened at the next start-up after the user has turned off. An endpoint switch, etc., can suspend the current runtime, but also does not mean that the user has shut down remote control.

Endurance Target Saves Only `workspacePath`Options `workspaceIdentity` and optional `initialTaskId`. `remoteSessionId` Remote connection identity, which is part of this process, is prohibited from re-establishing continuity across applications. The new process must wait for the renderer to sync the workspace context of the current window to the main; Valid login must also be read before startup JWT. None JWT Organisation `auth-required`, keep the enabled target and wait for the signer to log in to reread the certificate and try again. Log out immediately stop all remote control runtime, but do not clear the active target.

The final target will determine only the initial location of the mobile phone, not the threshold for recovery. Apply start-up only to restore last activated workspace, the final target is often not in the window; Far-end targets may not yet be reconnected. In both cases, it has to be started as usual. -Main `workspaceKey = workspaceIdentity?.trim() || workspacePath` Select the initial target:

1. The final target is in the current window snapshot: use it and `initialTaskId`. Unconnected Far `remoteSessionId`.
2. The final target is in a snapshot of other windows: the current window is out, restored from that window, and the original window is located.
3. The rest: use the first workspace of the current window that is available for writing; There is no first workspace for the Bridge entry. `initialTaskId` It's the final goal, not the other workspace.
4. Current window snapshot is empty: hold `idle`, wait for the next window to sync.

Automatically restores only the target from a workspace that has been recovered from the window, and does not allow the automatic recovery to start with local host, remote session or Agent runtime. After a successful launch under Article 3, the new objective has become the final one as usual. The drop point after the cell phone has entered follows the initial workspace selection rule above.

When a remote control is activated with an unconnected remote target, the target must be connected to the start time when it is later connected to this window. Window snapshot is the only source of workspace connections: Main synchronizes with each window when it is created, let runtime if the runtime target is remote and in this window snapshot `remoteSessionId` Same as in the snapshot. `workspaceKey` the value; The target is not in the snapshot. There are no new facts. Keep the original value. When you connect to a remote end, the desktop bullet window is reused by the same session without restarting; Last target belt. `initialTaskId` Time, Bootstream `initialViewState` Take it with you. Remote session replacement and failure are still updating runtime immediately before the HotSync. Cell phone reported location (%2)`mobileViewState`) still take precedence over `initialViewState`; The cell phone pairing during the distance from the line only reports workspace without a job.

```text
The last startup was successful ──> Save enabled target ──┐
                                         v
New desktop main -> wait for window workspace sync -> wait for JWT -> select initial target -> start device relay
                                                            |
            The final target is in this window ─────> Use the final target (including initialTaskId)
            The final target is in another window───> This window is given up and restored from that window
            The rest ──────────────────> The first workspace that can be bridged in this window (without initialTaskId)
            The window snapshot is empty ──────────> Remain idle and wait for the next window synchronization

Remote target connection status changes ──> window workspace sync ──> runtime.remoteSessionId follow snapshot
                                              ──> Connected: The pop-up window is judged to be the same session; initialViewState can contain initialTaskId

Login notification ──> Reread JWT + synchronized workspace ──> Retry recovery
Logout notification ──> abort start/stop runtime ──> auth-required (retain enabled target)
User explicitly stops ──> Clear enabled target ──> Keep idle at next startup
```

Return Request: Desktop automatically enters when the final target is not in a restart window `running`, relay on the device online, with the initial target being a workspace in the window; Restart until user has stopped `idle`. E2E See [AUTH-09](../testing/desktop-auth-config-e2e-cases.md#auth-09-auto-recover-remote-control-after-desktop-restart-reverted). The final goal is... SSH Project and long-range offline at restart: remote-linked, remote-controlled `remoteSessionId` The value equals the value of tab; When the mobile phone was disconnected, the desktop bullet window was opened under the project to follow the original remote-controlled connection. E2E See [AUTH-09-R](../testing/desktop-auth-config-e2e-cases.md#auth-09-rThe last remote control target was -ssh-remote offline pending when the project restarted).

Auto-restore is only reconstructed. The cell phone's still working. `web-remote-replayable` Attachment enters the existing share host; Desktop renderer still maintained `desktop-continuous`, can not spread replayable snapshot / cap semantics to the main desktop link.

External Relay no longer provided `bridgeToken` or `wsUrl`.`WebRemoteControlExternalWorkspaceBridge` Only describe workspace identity and `bridgeSessionId`.

The remote control page does not have an independent host profile, nor does it start independent. Agent runtime. Okay, you're on it. `workspace-bridge-open` Then create a new one for the phone Bridge `MessagePort` Attachment, and hang that attachment to the only Windows Host window of the target desktop local/remote workspace scope. Relay, it's just passing through. `rpc-frame`, do not parse PixCode Task, sstream or workspace business syntax.

Desktop renderer and Mobile Web remote control by different RPC Clint connects to the same host/service/runtime. Each attachment is allocated independent by host `connectionId` And credible. `clientMode` Local and SSH/WSL/Docker Desktop windows are both `desktop-continuous` Cell phone. `/remote` Yes. `web-remote-replayable`. Most created for each attachment owned-subscription registry; The next frame can only be written to own it. `subscriptionId` The MessagePort, forbidden to workspace after the broadcast, let the cell phone drop the desktop frame.

It's from the phone, Raw adapter. high/low Sidewaying through MessagePort sideband only; control object consumed before Channel parser, not become RPC request/event:

```text
mobile adapter high/low
  -> desktop main (no topic/session state)
  -> owning host attachment only
  -> trusted connection scope (serial + dedupe)
  -> existing workspace CLI: v4/connection/flow
  -> pause/resume only mobile connection B

desktop connection A ───────────────────────────────> continues draining
```

main/relay Unspecify Any connectionId; Most scope generated from owning subscription workspace/connection route. Remote host relay for downstream id to make a namespace prefix. port close line sending `closed` Later on, older SAT/DRN/timer And shall not be raised up.

`pixcode-server /ws` Fixed to replayable for all normal connections; Old. `x-pixcode-rpc-client-mode` Header will be ignored and cannot upgrade the browser or the normal WebSocket to continuous. desktop server-remote Node has first been protected by the existing servicer auth middleware `POST /api/rpc-host-capability` Get short-term, one-time randomity, then Node-only Header carries it with him for special purposes `/ws/host`. Created after service consumption was successful, eventually `connectionId` Still generated by server-to-connect. open/no-token Server also maintains the same border of "a visible application to a ticket for a single consumption"; No ticket, no valid ticket, expired or replayed.

```text
Desktop Node host
  │ POST /api/rpc-host-capability (inherit existing auth)
  v
Short-term capability ── First consumption ──> GET /ws/host ──> continuous trusted relay
       │                              │
       └─ Expiration/Replay: Reject └─ Server generates connectionId

Browser / any ordinary client
  └─ GET /ws (old mode header is ignored)──────────> replayable terminal
```

Every subscribe of attachment is calling CLI Creates a pending ownship before doing it. CLI SERVERS request-scoped post-response outsidebox fixed press `ACK response -> initial notification` (a) Writing; Even if two rows arrive in the same read, ACK The early arrival of the philical fire is still only entering the boundary. ACK Tie `subscriptionId` The only person who can be released in the same order is the only person who can be released. ownership filters ahead of assembly; foreign subId No memory. Stagging cap of 1,024 wires / 32 MiB, spilling empty whole batch and visible tags `fault.subscription.initialFrameStagingOverflow`, ban the shift single. Attachment close / salé promotion / unsubscribe emptying status with assembly. Unsubscribe is fully generated by owned registry `{ topic, subscriptionId, connectionId }` route, CLI Remove the three-man full match publisher entry, avoid the same nudity. `subscriptionId` Cross topic or connect with error.

CLI I don't know. initial/online Frame Use non-destructive Reservation: all PHYSICAL non-fiction before current transport is accepted; Failed to try again the same logical id/content. Topic encoder press CLI NDJSON In the past, the government has been able to create a new environment for the people of the country. And then we'll go through the raw exact. final-envelope meter/fragment, therefore actual play JSON Also not exceeding 1 MiB. Leave the attachments. `begin -> <=512KiB decoded chunk -> commit/abort` Operational services; Rendererhost Channel and host CLI NDJSON Separate measurement, prohibition full-data `attachment/put` fallback.relay/main Still looking at opaque `rpc-frame`, does not save upload statusing, checksum or artifact ref. Each subscription also holds a single tone `logicalFrameOrdinal`; host/renderer Assembler uses this to block late replay and reverse subsede, finished/fault/timeout . Tombstone unsubscribe/Clears on replacement.

The real metadata are from the same data as the real ones from the same message, from the same message, from the same team, from the Tool call, from the mission, from the plan, from the runtime status and from the question list. CLI/runtime.composer draft, scroll/focus/panel Until the non-submission status is maintained renderer-local; Once the input is submitted, both from the desktop and the cell phone, enter directly into the same CLI `CommandInbox`/runtime FIFO. V4. No more passing through. `enqueueTaskCommand` , the desktop is not kept renderer-local accepted queue; UI only keep sending optimistic overlay with projection/`commands/query` Reconciliation.

Remote workspace Bridge allows only antach to a desktop window that already exists and is not closed `remoteSessionId`.`remoteSessionId` By registry in Windows Host, still a workspace-level logical session; Main Only requests associated and forwarded scope, eventually verified by Host session `workspacePath + workspaceIdentity` After creating independent attachment. Cell phone cannot create a new one SSH / WSL / Docker remote session, also cannot access session A to workspace B under Host; Isolation continues. `workspaceIdentity?.trim() || workspacePath`.

Desktop renderer must be passed after remote directory selection or reconnecting to determine canonical path and destination `BindRemoteWorkspaceSessionContext` Put in the same group `workspacePath + workspaceIdentity` Tie back. main/Host The logical session. Tab, remote history, and the value used in the visible workspace list will be used by Bridge if it is not consistent with the value of the main database. `REMOTE_WORKSPACE_IDENTITY_MISMATCH` Refuses (3.12.0 used to be unable to connect a mobile phone to a remote project due to the lack of this bind after a new connection).

Process recovery is still triggered by the desktop life cycle: real window close, appquit, update inventory closes the attachment and recovers the corresponding Windows Host or all of it; Cell phone. bridge/relay Disconnect, refresh and replayable reconnect only releases short life cycles attachment, does not destroy Windows Host or is still used by others. The border is unchanged. `workspaceIdentity + remoteSessionId` Route, and don't sink replayable status down to main.

## Task Message Streams

The desktop and cell phone are connected to the same. service/runtime, but delivery profile is determined by a credible attachment, not an UI parameter:

- Desktop end (including remote workspace desktop window) fixed `continuous`, maintain complete real-time data flow.
- Web Remote Control Fixed `replayable`, for breakwire, page refreshing, late subscriptions and Gap restoration.

Replayable is not replayable. Relay is still only passing through. `rpc-frame`; connection-level saturated/drained From taskmain via owning MessagePort sideband host/CLI.topic seq, subscriber buffer, fragment assembly, gap/resync and snapshot by host facade with CLI publisher/client It's not like I'm going to be able to use it. relay/main Do not hold conversion business status.

The order of recovery after the re-establishment of the cell phone host Gap or attachment is:

1. Re-intach Bridge, V4. `hello/clientHello`, get a new, credible contact.
2. Automatically resubscribe to active topic; It's legal. `{logEpoch, seq}` Try resume, otherwise snapshot.
3. snapshot complete assembly after whole; `toSeq <= localSeq` Quietly forsake.
4. Gap, trigger only once. `v4/conversation/resync`; Resume breakup mandatory snapshot.
5. Restore from program permission/elicitation, queue/guided I'm not sure I'm going to be able to do that. ACK For unknown times `commands/query` Reconciliation.

CLI ♪ Runtime change ♪ `logEpoch` And trigger snapshot. Last process explicitly returned without entering transcript `fault.command.inputDiscardedOnRestart` and sustainability `delivery`; Old runtime `queue/guide` Quiet settlement, only those that do not enter transcript `startNow` or `unknown` Prompts the user to confirm the re-isputation, which cannot be automatically re-played. Replayable snapshot restore authority, queue, undependent renderer localStorage.

The blockages can't be done by normal. owner-only Content stream filter. `permission_request`,`elicitation_request`, corresponding to response, terminal and snapshot invalidation must be visible to the online client with the task, or at least trigger snapshot alignment.

## Web

`/remote/v4` is the V2 login with the QR direct connection, the callback mode precedes the login door. Develops/builds an alias to follow the route configuration, using V2.

Mobile web connection process:

1. Identification code/state (b) Retract and save login state jumps; Or we'll pass first. JWT Login is closed, then parse. sid/mid/name/app_version. None SID The current account device list is read from time to time, and the most recent device is still lined directly, otherwise the refreshable device list is displayed; Write back after selecting the online device URL.
2. Pass. `WebRemoteControlTerminalTransport` Application role=terminal token, connect ws2?token&mid, send V2 auth_init (device_sid); 401 Back to login, AUTH_FAILED Displays account attribution failed and account switching actions.
3. Paired after sending `bootstrap-request`; V4 Optional with Response `desktopAppVersion` Verify URL. Correct and Navigate for First Unconsistencies, and keep the page when it enters the page, and prompts to confirm and reload it; Keeps the behavior of the old desktop when the field is missing. And even Bridge's health will be re-checked when reconnected/back to the front desk. [v4 Version Sync](./remote-v4-static-deployment.md#v4-url - synchronized with the actual version of the desktop).
4. Priority adoption `mobileViewState ?? initialViewState` The workspace of Middle Bridge; When the old target is absent or offline, back to the first workspace available for Bridge. Offline items are selected only if no candidate is available.
5. If the target remote workspace does not yet have a Bridge condition, render home-only `Root`, the list of reserved workspaces and the reconnected entrance; This does not create workspace Bridge at this time, nor does it open up task operations that rely on workspace services. Shows the wrong page when there is no optional workspace. Workspace list by ProjectSidebar in projectService From `listWorkspaces` I'll see you later. [Virtual project § 6.0.3](../superpowers/specs/2026-09-09-virtual-project-design.md#603-shared-host-admission of the new directory of the mobile project). home-only Empty service continued. `ProxyChannel` Named contract: `onXxx` Event, `onDynamicXxx(arg)` Synchronize return to Event, other undiscovered methods of hiking `undefined`.home-only `Root` After Mounting with Bridge `Root` The same mark marks ready, the subsequent change in pair status only updates the banner and is not replaced by an loading page or by a re-encumbrance of the head page. When the same remote session has been opened and is then disconnected, cancels the validity of the service, maintains the current Root only content and draft, and displays the breakwire banner; For more details.[Reconnection of workspaces](./mobile-remote-workspace-reconnect.md).
6. Target can create Bridge when sending `workspace-bridge-open`♪ With ♪ `createAcknowledgedWebRemoteControlRelayProtocol()` Will `rpc-frame` / `rpc-frame-ack` App payload fit `IMessagePassingProtocol`, maintain the fraction, ACK With the transmission back.
7. `connectViaProtocol()` Render `Root`; Threadscreen by `WebRemoteControlMobileShell` Manages the first page/chat page, with a wide screen using the remote control sidebar. The initial workspace selection and the page drop point are two states, and cannot be equated with the selected tab.

Cell phone. V1/HMAC,`/web-remote` Routes, login waiting pages and `remoteControlToken` / `relayOrigin` Old HTTP Removes all Bootstraps. Authentication/connection owner, error recovery and time series [Relay V2](./relay-v2-pairing.md#first-time-mobile-phone-access-and-recovery-05).

## Feature Exposure

Current Disktop Main `createWebRemoteControlFeatureGate()`, its default value is `true`No, you don't. production/development Environment automatically disables remote control. The production environment can be activated and access to connection information through established remote control portals; Production builder can no longer be considered a startup IPC Denied or status hides a 2-dimensional code of assurance.

`WebRemoteControlFeatureGate` Retain significant disablement capability: injection `false` , status does not return valid remote connection information. This Gate is a functional switch that does not replace the following call source verification of the boundary with the internal document. I'll see you on the line. `packages/desktop/src/main/index.ts` I'll see you on the switch. `packages/desktop/src/main/webRemoteControlFeatureGate.ts`.

## Start Call Borders with Office XSS Relations

Open `WebRemoteControlDialog` It's the user's access to a remote-controlled portal at Web. Sending startup via login-ban when current target is not reusable runtime IPC; Two-dimensional code no longer provides a refreshing pairing operation. Desktop Main does not superimpose second recognition of original.

```text
WebRemoteControlDialog open (signed in)
        │
        ▼
Desktop main: window/source check
        ▼
Manager: issue internal one-time ticket (short TTL)
        │
        ▼
Manager: consume ticket exactly once -> start relay
```

Manager still generates binding `windowId + workspaceKey + remoteSessionId` Short TTL one-time internal instruments, of which `workspaceKey = workspaceIdentity?.trim() || workspacePath`; The instrument may not enter a shared agreement written by a renderer, nor may it be written in a log, telemetry or ordinary setting. It's for binding. `startAuthorized` Call and goal alignment, but because of the same IPC The request will be issued immediately, so it is not a user-authorised document, and it will not prevent the attacked Enderer call from starting. IPC.

IPC Handler's manager dependency type is exposed only `authorizeStart`,`startAuthorized`, `notifyAuthStateChanged`,`stop` and `getStatus`. Direct `start` within the manager life cycle, cannot enter renderer-accessible IPC Dependence on interfaces; Refresh pairs IPC Deleted. The authentication notice contains only the state, which is read again to the certificate. Retention of public type of return `cancelled` Compatible branch, the current Disktop start will not produce the final state.

Start-up, window closure, user stoppage and document overtime must invalidate the unconsumptionable document. Resume " Last enabled " on application startup is still an internal life cycle operation and cannot be bypassed workspace/session Tie it up.

Office Document XSS The root causes of the boundary `docs/ui/office-file-preview.md` Definition: Untrustable links must be negotiated white lists, DOM Cleaning, clicking intercepts and controlled external chains are opened. The removal of PET confirmed that these root causes would not be altered; The price is if there's a new one. XSS Or the border is bypassed. The attack code can be called directly to remote launch again. IPC, the internal paper does not provide proof of the user presence. The security assessment must not treat the document as Office XSS Compensatory control.

It's hung through existing login, device matching and workspace Bridge `web-remote-replayable` The client can open the terminal. Windows Host's mobile channel allowlist `ServiceChannels.Terminal`, Current local/remote It's from the Attachment. `ITerminalService`, which supports existing compacts for creating, input, output, resize and dissose. Work catalogues and label maintenance have been achieved; Cell phone. PTY The rules of attribution and closure are set out in the following section. Do not add an authorized document, an independent phone runtime or a breaktimer.

2026-10-22 Restored statement: previous exclusion of Telminal from mobile phones resulting in the opening of terminals with paired clients before service calls `Channel name 'terminal' timed out after 1000ms`. Only the channel will be restored; Other channels still run by the original allowlist, Source Management, Provider The public channels are still closed. `desktop-continuous` Continue to use the original complete service collection. Office XSS The repair and existing remote control rights, matching, binding of targets remain independent and do not bar normal cellular terminals to replace these boundaries.

```text
Mobile phone -> existing pairing / workspace bridge -> mobile phone allowlist -> current Host Terminal -> PTY
Desktop -> Original continuous attachment -> Original complete service set ------> Current Host Terminal -> PTY
```

Return: MRO04 Web, Loopback Relay and PTY Validation of cell phones to open, input, output, close and open, and desktop existing terminals to continue with the command; Host RPC Tests to keep other channel rejections against desktops.

### Connectivity of cellular terminals (2026-10-22)

The cell phone returns from an existing session to the home page, creates a new draft for the same item, and returns the original session, and worksspace Bridge changes. Original terminal label, xterm history and host PTY Keeps, input, output, exit notification, resize and visible close must use the current connection. Restore only DOM, continue to hold released old RPC Agent, not satisfied with terminal warranty contract.

Permanently enter, output and close the terminal connection is held by the existing side view session; React component only updates the connection binding when it is reset, not recreated PTY. Repeatedly mounts the same service agent for non-renewal of subscriptions; Could not close temporary folder:%s The visible closure only releases the currently bound one time. PTY and subscribe. Resize has been processed by the service agent for the currently mounted component, keeping the original schedule and not moving the resize request of the old component to the new connection. Re-approve existing client naming spaces (cell phones using stabilizer devices) and workspaceKey(Deeply uses a source identity) workspaceIdentity). Do not mount or re-link each other's security entries, even if both devices have the same local path, and do not use old PTY id To other work areas or machines; The process resumed after Host ' s withdrawal is not part of this contract. (a) Reuse the same rule for the desktop sidebar terminal; The bottom terminal maintains its original life cycle. Desktop input and subscription remain the same when the connection remains unchanged.

```text
Before repair: new bridge is ready → old bridge is released → original label is re-hanged → input/subscription still uses the old agent
After repair: the new bridge is ready → the original entry is bound to the new agent → the original PTY continues to input/output
                                     └→ Old subscriptions are released, late events are ignored
Desktop: The original service agent remains unchanged → the original PTY/original subscription continues to be used
```

MRO04 Add a new draft to the item and return the original session: original tag ID, shell PID , the new command has a complete output, and then it closes and reopens normally, and the original terminal of both the bottom and the sidebar of the desktop continues. The command completes the determination that this output tag and the work directory are visible at the same time and returns this complete snapshot. Completed tag output after work directory, avoiding waiting conditions for old directory output of the same terminal; Do not replace this command output with the first output arrival.

### Cellular terminal owner and recycling CR-01,2026-10-22)

Confirmed behavior: Refreshing page to close old terminals; Same Page workspace/bridge Retention for a change PTY; Disconnects to close the terminal after the existing 3-second width has been broken, and creates a new terminal when reconnecting opens again. The first-term reconnected random waiting period for connection must be within 3 seconds, otherwise the cut-off line will be considered as a confirmation of the break-up.[We'll split up again.](./relay-v2-pairing.md#Reconnect and break up). Turning off mobile browsers, cutting devices, remote-control stoppages, power failure or kicks all end the old owner. The short cut-off line is maintained within the width. The unmounted notification is not a reliable prerequisite.

Main 's window remote control runtime only for page sessions and owner life cycle: Web stays within one page connection `terminalClientSessionId`, bootstrap with bridge-open (a) Carrying the marking; Main Distribution is credible `terminalOwnerId`, before you can hang on to Bridge. Replace owner when new page identifiers are received; Confirms that the breakup ends with the existing width, owner, not single bridge/attachment Released and ended. Desktop terminal does not add a cell phone downer.

Windows Host only holds the owner in local/remote Created terminal ID in scope, packaged with Terminal service, no new PTY runtime. owner replacement/release first invalidates old scope, then dissose; A new person cannot be registered to the new owner if he is already on the way to recover it even if he is late. The old attachment and late requests cannot be resurrected at the end of the day. The same owner belongs to the same new attachment. When the old client does not declare a page session, the terminal will only be recycled through the session life cycle, and no owner will be allowed PTY.

```text
Page Session → Main allocation owner → Host owner → local/remote Terminal → PTY
Change the same page to bridge ────────────→ Same as owner / original PTY
Refresh/confirm disconnection/remote control termination → owner invalidation → recycle all owned PTY
                                        └→ late create immediately dispose
Reconnect → new owner → UI clean up old keepalive entries → new PTY
```

bridge-ready returns the owner identification. UI uses it for the end life cycle without changing the namespace of the stable device in the draft. ♪ Downer, end generation ♪ bridge-degraded, restore the existing perimeter bootstrap/rebuild Paths; Old xterm/terminal ID cannot be bound to a new owner. Host Count `terminal.open` Retain for diagnostic purposes.

The recovery of the same-page failure may result in the reconstruction of the entire React Root on the draft page. Sidebar tag updates must be synchronized with workspace memory; The old Root cannot be saved until the unmounted effect of the old Root. The first render of the new Root predates the old Root's passive cleanup, where the late saving loses the label references, leaving something alive but unable to return. PTY. The restoration of the same owner, the same workspace must keep the original tag ID, history and PID, the label after the visible closure cannot be restored.

The unmounted sidebar instance can no longer submit an entire label or a folding state snapshot. (a) The browser closes while waiting for the main process to be permanently deleted, and the App may be reset by a login page or error; Releases the selected resource after the old close has been completed, but only the selected tags selected during the click must be removed from the last memory of the old workspace, and the new entry labels and folding preferences must be retained. This time, only the old snapshot is covered without changing the existing behaviour of receiving the closure of the re-mounted browser label.

```text
Shutdown waiting -> App uninstallation -> New instance submission tag B -> Old shutdown completed
                                           -> Latest workspace memory only deletes old tags -> Keep B
```

Confirms that the end-action of the breakout must also release an old client without a page ID attachment; No owner doesn't mean no terminal resources. Normal old client Bootstream does not end active attachment. Late Subscription to Terminal by RPC Requesting a border to be rejected and returning an independent subscription error shall not be sent as a terminal output, nor shall it cause an abnormal exit from share host.

```text
Sidebar interaction -> canonical commit -> synchronize workspace memory -> new Root reads the original tag
Confirm disconnection -> cancel bridge in transit -> release attachment -> owner / legacy scope recycle PTY
Late listen -> RPC rejects this subscription -> logs error; other subscriptions and desktop terminals continue
```

Validation: Host owner compatible with Main Life Cycle Single Coverage Recovery, Late to Create, Late to Old Page Request and Old Client. MRO04 Yes. macOS The real shell after the Electron + Chrome phone view is refreshed through the page, the long cutback is restored and the browser is shut down PID Recycle the claim while retaining the same page Bridge replacement. PID, the bottom of the desktop and the sidebar terminal. See you at the evidence. [MRO04 Overwrite Matrix](../testing/conversation-session-e2e-coverage-matrix.md#mobile-phone-remote-control-terminal-recovery-mro04-2026-10-22). The remote end of the chain resulted in the reporting of clean-up errors when the bottom service was not available, and the remote process could not be claimed to have been completed.

## Workspace Hook Trust Review

Workspace Hook Trust does not copy business status in relay, desktopmain or renderer. Desktop continuous and Mobile/Web Shares one and the other CLI Runtime review registry:

```text
project Hook discovery
  -> CLI Runtime immutable snapshot
  -> Runtime review registry (the only authoritative)
       ├─ continuous delta -> Desktop Settings
       └─ replayable snapshot/delta -> Mobile/Web Settings

Settings decision
  -> trusted connection facade
  -> sendConversationCommandV4
  -> CLI CommandInbox
  -> task/run/remoteSession/workspace/bundle/generation validation
  -> Trust mutation or fail-closed reason
```

Binding:

- Host capability `workspaceHookReview` And Clinent UI Capability `workspaceHookReviewUi` Separate declarations must be made; Missing equal value at false.
- I'm sorry, but I'm sorry, but... `pendingInteractions[kind=workspaceHookReview]` Projection, mobile phone, gap/resync Or reconstruction only restore, not settle Runtme request.
- Command target binding `taskId + runId + remoteSessionId? + workspaceIdentity + bundleDigest + reviewFlowId + generation + interactionId`; Any match is denied before the store status status.
- renderer pending-command Only saves digest/ACK Status. ACK When you don't know. `commands/query`, does not perpetuate or automatically replay the original trust status.
- Runtime create new epoch; Old input, Allo once and pending positive command cannot be used over epoch.
- `workspaceHookTrustEnabled=false` , which is not read Trust store, does not create review; Protocol Host can close the field back to hard block at the trusted Bootstream border.
- Managed Danny always higher UI/CLI Created Trust; relay/main Only by opaque command and projection, do not hold copies of policy, Trust store or case.

### 2026-09 Virtual Project Directory Navigation

(a) Mobile phone home reuse ProjectSidebar, which is read through the current base entry line collection for the Host project; Cell phone, shell, only owned home/chat Returns the status with the browser. `workspace-bridge-open.project` It's strict. projectId/hostId Intent, projectService of the window Host is ready to execute the directory by mail. It allows the creation or reuse of directories on online physics, logical scope, and does not allow the creation of hidden new physical connections, host or Agent. Preparation of pre- and post-censorship checks of intergenerational, project entry and physical connectors of members; Only keep the current navigator. RPC Promise, retesting the distribution directory without repetition for the same Bridge information, canceling/ closing/subsequent navigation and rendering late results invalid.

Host returns trusted workspaceIdentity, remoteSessionId Cwd Backwards shared-host Attachment creates a mobile phone that is available Bridge. Item/provider/The initial input will only be transmitted during the Root interface in Web, the Main without a draft or task business status. Desktop direct continuous, mobile snapshot/gap Recovery, owner/lease and CLI The stand-alone rule for ComandInbox remains unchanged.

Renderer has existing coposer persistent: press workspaceKey It's... `__draft__` scope Save Optional projectId, with text/model. Root rebuilds or pages restore this choice before prewarm; New uncategorized draft writing for visible NULL Clear. taskId History opens first. Not after a long mission. projectId Copy to session partner scope; Attribution of submitted tasks is still only owned by the Host app library. Main, Relay and shared-host None of the drafts are held.
