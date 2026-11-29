# PixCode Development specification for moving-end events

## 1. Objectives and rules

This paper defines the mobile offline notification capability. Desktop and Go server are connected to the notification protocol, connect owner, and the event class is synchronized with the request (one call, no automatic retry); The default closure requires the deployment to fill in the delivery address and the secret before the actual transfer is made; The device interface is optional.

- agent-im Deployment completed, inter-services available; An example of a document is not documented through the Nacos configuration.
- An optional query of valid App log-in equipment through an AB interface; Send always using the authentic account original user_id.
- (a) Allow valid account numbers to be sent to all devices without the equipment interface being configured; Configure requires the current valid App login device without saving the historical permanent mark.
- Automatically discovers notification eligibility after desktop login in order HTTP (b) Report, without the need to open remote control; The closure of the remote control does not affect notification.
- Overwrite local, loaded desktops SSH, WSL, Docker workspace and backstage jobs, do not require Renderer to open the session at this time.
- Only real-time notification. Desktop breakup, exit, HTTP (a) Failure to preserve an open event and not to re-establish a historical event when eligibility is not in place or without notice; Server accepted task can be sent one time, not automatically retry.
- Skip the system Push when the source desktop is paired; When not matched and valid equipment is present. Business events that are unknown or cannot be reliably identified are ignored.
- No additional notification centre, MySQL notice form, desktop waiting list, marketing push or IM message migration will be added during this period.

## Status and life cycle

```mermaid
flowchart LR
  A[Login or recovery] --> B[HTTP query notification qualification]
  B --> C[Main binding account and environment]
  H[Host real-time event] --> C
  C --> D[HTTP POST notification/events]
  D --> E [Authentication and source desktop ownership verification]
  E --> F [Send synchronously within API request]
  F --> G[Pairing and solution status review]
  G --> I[inner-send original user_id]
  R[User enables remote control] --> W[Independent WebSocket control connection]
  W --> G
```

Main is the only person who reports; Host remains a producer of business events. Login, restoration, cut-up update, pass every 60 seconds HTTP Refresh; Old account numbers and the results of the hierarchies of the old environment are invalidated. HTTP Notification does not create WebSocket and does not grant control powers; The remote control is activated to establish the control connection, release the control connection and attachment upon closure, and retain the notification eligibility.

When no data_lookup_url is configured, the delivery is enabled and the account number is valid to report, and the recipient will search for all the equipment upstream by using user_id. Use valid equipment qualification and targeted dispatch when configuration of search addresses; The query failed to suspend reporting and could not be returned to the full-equipment mode. Global enablingd remains under the control of the deploying party.

Matching inhibition is effective by source desktop. HTTP Do not depend on desktop WebSocket; Redis queries are successful but no valid presence indicates that there is currently no known pair to send. Redis query error still stops sending, numbered skipping the entire notification. The old WebSocket incident still requires validity. There is a parallel window for verification and upstream submissions, and no withdrawal of commitment has been submitted.

## 3. Events and events HTTP Agreements

### 3.1 Incident Identification

Host/services Observation CLI/runtime An authoritative projection, independent of subscriptions to a mobile phone with a Renderer display. Main, connect and report, Go server, identify standard events, check and route, do not interpret remote control RPC Split or answer text.

| kind           | Trigger Rules                                                                      | Exclusion                                                                   |
| -------------- | ---------------------------------------------------------------------------------- | --------------------------------------------------------------------------- |
| question       | Add Normal userInput Interactive to process, stable                                | Plan confirmation, text queries, automatic resolution                       |
| approval       | Add a real user-waiting interactive mission                                        | Automatically release, automatically reject, common tools call              |
| plan           | Additional plan confirmation; Structure tags based on ExitPlanMode / plan_approval | General planning text, todo update                                          |
| task_completed | Current Session Execute Entry completedSuccess                                     | completedInterrupted One-time model is over and sub-missions are done alone |
| task_failed    | Current Session Execute Accesser                                                   | Intermediate tool error, auto-retest, user-initiated interruption           |

The completion/failure follows the end of a user input session after execution and does not require the end of the long-term goal as a whole. Final based session projection, not directly copying desktop local notification completedInterrupted The behaviour of the display.

Initial snapshots, reconnected snapshots only establish baselines; Historical restoration does not generate notifications. Workspaces are kept in isolation and are not combined with remote workspaces by the same name. No new startup for observation notifications Agent, restore historical conversation or establish a second state of business.

The same fact is generated by business owner to stabilize events_id, repeat observation and reuse the logo. Lack of stable interaction or implementation of markings is ignored without speculation. Multiple windows may not create the same notice separately.

### 3.2 HTTP Report.

- `GET /api/v1/remote/notification/status` Use PixCode Bearer JWT, return `data: {protocol_version:1,event_transport:"http",status:"available|unavailable|unknown"}`. New desktop must be confirmed HTTP Capability, don't back off WebSocket.
- `POST /api/v1/remote/notification/events` Use the same authentication as `{device_sid,event}`. In the past few years, the Internet has been used to promote social networking, including through publications, events_id, kind, workspace_id, session_id, run_id, intelaction_id, state, occurred_at, locale.
- Reuse existing desktop registration API and serial register owner to obtain DeviceSID without creating a separate device identity for the notification.
- Server from JWT Get the user and check DeviceSID attribution; The text does not allow the specified recipient user to be assigned. Uncertified or equipment overruled, unknown version and type of business signed.
- Success HTTP Response is `{code:0,msg:"",data:{event_id,status:"accepted|ignored|rejected"}}`. accepted only indicates successful reception and does not mean cell phone service.
- Main, one more time per incident. HTTP (a) Attempts, memory expunging, including both in-transit and failed attempts; Do not replay due to time overruns, grid breakers, cut marks or responses. (a) The total time limit of 20 seconds for reporting (including equipment registration and event requests) and the eligibility check is still 5 seconds; Cuts aborted the old request. Server uses the Redis event key and upstream dedup_key gill etc.
- The first three types of interactive resolution are still sent to state=resolved. Close first to be covered by the opening event that cannot be delayed.
- Normal remote control data still needs pairs. Desktops Only Pass HTTP Notifications are reported that Relay WebSocket only carries remote controls and does not carry notification fields or messages.

## 4. Service-end realization of boundaries

### 4.1 Responsibilities and settlements

| Subsystem                                  | Duties                                                                                                                       |
| ------------------------------------------ | ---------------------------------------------------------------------------------------------------------------------------- |
| Share protocol                             | Strong type, run-time schema, new capability consultation, compatibility test                                                |
| Host/services                              | View and classify five types of events from an established business, without relying on visible pages                        |
| Desktop Main                               | Account-level notification eligibility and HTTP Reporting; Remote control WebSocket is held independently by windows runtime |
| Go Notification Service                    | Certification and attribution of equipment, consumption of standard events, HTTP Reply                                       |
| Notification of application/field services | Qualifications, thorium, etc., interactive end state, pairing inhibition, template and validity period                       |
| httpx adapter                              | Unacknowledged device query and agent-im Request for signature                                                               |
| API Sync Send                              | Single dispatch of received notification without automatic retesting, status review and outcome indicators                   |

Reuse existing layers and rely on injections; HTTP Details are not entered into Relay business agreements; The Go controller does not hold storage directly. Combining a visible root injection to the notification service and port.

### 4.2 Cross Pod Status

Pair the presence to write to Redis, separated by environment, user, source desktop. Registration, heartbeat, control activation and disconnection are responsible for updating; Writing and cleaning by connection ID/, the old connection cannot delete the new connection status. API Synchronize Send Not some API Pod's Memoory Hub extrapolated global pairing.

HTTP Source allowed no presence; The old WebSocket source still requires effective presence. Redis read failure is treated separately from missing records. Heart beat case is used for failure detection and is not used as an inference for business completion or interactive resolution. It was confirmed that the lack of pairs and the inability to judge must be recorded separately.

### 4.3 Admission and dispatch

1. Verification of origin and notification eligibility; Generates stable event keys by user, source device, event_id isolation.
2. returns signored; Other events are sent from the current request synchronized and received upstream and returned afterwards. Redis went to intercept local repeats and returned to signored.
3. API Check the validity period, the interactive end mark and the current source desktop matching status.
4. Re-search the valid device before sending it when you configure the query address; Could not close temporary folder:%s
5. Use original user_id call from authentication source inner-send; omits the data_ids when no query address is configured, configures the list of queries then enters them; The template contains only a short reminder and does not contain the task result.
6. Each incident is called only once downstream; Network error, time overtime and business error returned re-projected, not automatically retrying, and should not exceed the life of the event.

ddup_key uses stable event identity, join pixcode Name space limited to 64 bytes; The same event does not change the key. Redis to remark to keep 24 hours without saving to load. Client time is used to pass judgement and cannot be renewed by re-mergering or re-testing.

Status reading error, configuration query without device, paired, resolved, expired separate records and stopped. Parameters and signature errors stop and alarm. No additional MySQL notification centre or extra reliable outbox.

## 5. Configure and external interfaces

### 5.1 Equipment search compacts

The following is a development contract to provide an interface, which does not imply that the current user state/me interface has been removed. (a) Address configuration; Server does not access or save upstream user access token.

```http
GET {device_lookup_url}?provider={provider}&user_id={pixcode_user_id}
```

The request does not send Bearer or Push signatures, searching for identity from server authentication user records. Standard for use of parameters URL code.

```json
{
  "agent_user_id": "10001",
  "devices": [{ "id": "dev_example", "platform": "android" }]
}
```

- The response contains only the account number, the product and the current environment for valid App login devices. Agent_user_id retains as a device interface compatible field and still validates as a digital string, but not as a Push user_id.
- Devices[.id must be registered with the mark zbot*<device_id>*<user_id> The same data_id; The suffix must be equal to angent_user_id. Untransmitted Registrid, FCM Token or Relay DeviceSID.
- Support for additional original device fields; Equipment is not eligible for empty weight. The query failed or the identity field abnormally is unknown, not disguised as an empty list.
- Skip query when interface is not configured, omits data_ids push all devices, and does not call the user-type Bearer/me interface.
- Cell phone's in charge. SDK Registration, account switching, exit and remote removal; The equipment interface should reflect the breakdown relationship in a timely manner. The recording of equipment does not guarantee that the system ' s notice authority has been activated, and the final delivery will still need to be verified by a genuine machine.

### 5.2 Nacos Configuration

Adds a mobile_push block to the main configuration. The following configurations are read by server, examples of which are closed by default; This code delivery does not modify the line Nacos.

```yaml
mobile_push:
  enabled: false
  base_url: ""
  app_id: "pixcode"
  secret: ""
  device_lookup_url: ""
  device_cache_ttl: "30s"
  http_timeout: "5s"
  event_ttl: "5m"
```

Checking the address before opening is valid for completeness, duration and number of certificates. Secret is supplemented by the deploying party and is read only at the service end and does not enter the client, queue or log. Configure new notifications and queue follow-up after closing, without prejudice to ordinary remote control; Reopens to not retrieving an event that has expired or has Skipped.

### 5.3 Push Request

```http
POST {base_url}/agent-im/v1/push/inner-send
Content-Type: application/json
x-auth-appid: pixcode
x-auth-timestamp: <Unix seconds>
x-auth-sign: <lowercase hexadecimal MD5>
```

```text
sign = md5(appid + "&" + timestamp + "&" + secret)
```

```json
{
  "user_id": "00000000-0000-4000-8000-000000000001",
  "device_ids": ["dev_example"],
  "kind": "task_completed",
  "title": "Repair login interface timeout",
  "body": "Task completed\nPixCode Remote Control · macOS",
  "dedup_key": "pixcode:task:example",
  "data": {
    "v": "1",
    "open_target": "pixcode_remote_control",
    "source_device_id": "desktop_example",
    "conversation_id": "session_example",
    "run_id": "run_example",
    "event_id": "event_example",
    "workspace_id": "workspace_example"
  }
}
```

`device_ids` Optional: Directed when entering non-empty lists; nil or empty list in JSON ∙ omitted, which is pushed upstream to the user ' s full equipment. When the device search address is not configured API Synchronize sending Directly to authentic account original user_id, omitted Configure the query address. The query failed or the empty list did not skip.

`data` Passing through to clickExt. `open_target` Fixed to `pixcode_remote_control`.`source_device_id` Corresponds to the source desktop DeviceSID, `conversation_id` Corresponding session ID; `run_id` Only executes the identifier and does not replace the session ID. Ext's source, Push_id, target_user_id is still generated upstream; The title and text remain on the outer layer, with no change in the type of business event, signature, etc., and no automatic re-testing.

Regeneration seconds per request timestamp/sign, the time difference does not exceed the upstream 10 minute window. Kind not exceeding 32 bytes; Title does not exceed 40 UTF-16 Units; Body is restricted to 100. UTF-16 Units; Data does not exceed 1KB. The file does not contain the full text of the question, the order, the code or the outcome of the task.

HTTP 401 Operations code = 401, processed by signature error, code = 400 as parameter error and code = 502 as recoverable upstream failure; Other responses are checked simultaneously HTTP And business code. Dedicated=true indicates that it is heavy; Devered=true means only that at least one of the complaints will be admitted; Data_count is the number of admissions and cannot be considered as actual service. Reasons for zero acceptance records and verification of equipment/UID Corresponds, do not randomly replace to reset the re-offend.

The mobile phone clicks on the notification to verify the current account number, locate the source desktop and session, and reload the status and permissions. No control or data access is granted by notifying the payload; Disable remote control is not automatically enabled by clicking a notification.

## 6. Receiving and inspection and delivery

### 6.1 Functional impact and non-variant

| Level          | Entry/link                               | Authority owner and effects                                     | Must keep it.                                              |
| -------------- | ---------------------------------------- | --------------------------------------------------------------- | ---------------------------------------------------------- |
| must-inspect   | Login, cut, recovery, remote switches    | Main Management HTTP Report and independent remote connections  | No automatic open controls, no kick connections.           |
| must-inspect   | All loaded task areas                    | CLI/runtime Provide facts, Host Classification                  | Do not change the task, do not rely on page subscriptions  |
| must-inspect   | Relay and API Sync Send                  | Server Verify, Redis Status, Sync sent                          | Cross-Pod, sub-separation, account isolation.              |
| should-inspect | Cellular Control and Click Notifications | Original Control Attachment, Validation of Business Permissions | Remote control cannot be performed without opening RPC     |
| invariant-only | Desktop Local System Notification        | The original display of links.                                  | Do not change the original preference and display behavior |
| invariant-only | Local/remote real-time sync              | Original continuous/replayable owner                            | Not a gangster, not a snapshot.                            |

(a) Status, verification, dispatch is a change in the current round; There is only one "phone transfer notification" switch on the user side (see 6.4) without adding other UI or visual styles. The testing of service source events, Main forwarding and mobile phone interaction needs to be independently validated and cannot prove the complete link with a single-layer mock.

Code reading portal: Main webRemoteControlManager We're not going to be able to do anything about it. Host's pixcodeTaskIndexSyncer and a projection of the session; Relay V2 and protocol-v4 schema. Existing UI taskNotificationOrchestrator Classifications can be checked, but not producers of back-office events. When the code map is not available, use a direct call chain, which does not allow for the purported indexing of the chart.

### 6.2 Examples of acceptances

Below MP01–MP13 Product syntax. App Businesssheet retired, connected E2E The actual scope of this can be found in coverage matrix; The scene is not validated and continues to be preserved.

| ID   | Prefix and Actions                                                                                        | The assertion.                                                                                                     | Evidence                                        |
| ---- | --------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------ | ----------------------------------------------- |
| MP01 | (a) The login account number is not equipped; Then a valid device appears in subsequent queries           | Do not create WS; Once eligible HTTP Report, no control.                                                           | HTTP, WS, Status Log                            |
| MP02 | The notification is now available to open and close the remote control.                                   | Create WS only remotely; After Close HTTP Alert continues. Control's down.                                         | WS Number, RPC Rejected, UI                     |
| MP03 | In turn, it produces regular questions and answers, competence, confirmation of plans.                    | Three types of send-in-one, steady ID; Solve state to prevent unsending alarms                                     | owner projection, event, Push request           |
| MP04 | Success, final error, user interruption, tool retest, sub-mission result                                  | Only completedSuccess/error (a) Trigger; Other no-fault                                                            | Real state conversion, network count            |
| MP05 | A cell phone match creates an event, and a break creates a new incident.                                  | The former skips and does not re-offer, while the latter sends to the effective equipment                          | Relay, API Sync Send, Push Request              |
| MP06 | Desktop break-up/incident when not ready, restore or restart                                              | (b) No follow-up; Initial/reconnected snapshots only established baseline                                          | Break-up time series, request count             |
| MP07 | The server process has been accepted; Push Network Timeout, 502, 401, 400                                 | (a) One dispatch, without automatic retry and with no change in key; 401/400 Stop; I'm out of time.                | I'm sorry, make upstream, mission record.       |
| MP08 | Cut, cut the environment, exit the device and the late query results are intersected                      | The old result is invalid; No device stopped after configuration query. Read error stopped                         | Identity, request and connection                |
| MP09 | Two windows/same-name long-range path to observe events simultaneously                                    | (b) No clustering, no duplication; Backstage session triggers                                                      | Local and Representative Remote Host, Stable ID |
| MP10 | Multiple Pod, old connection disconnected, resolved first, state and distribution.                        | Old connections are not clear for new status and closings are not reopened; Notified not to undertake withdrawal   | Redis, co-test, API Synchronise Sending Log     |
| MP11 | Not certified/terminal/Forged recipient/unknown version or kind                                           | (a) Exceeded refusal; Unknown business ignored, continuing legal connection                                        | schema, HTTP Return, line up.                   |
| MP12 | Multiple devices, duplicated input, zero processing, changes in account numbers when clicking, old client | Original user_id/Optional obligatories; Upstream processing does not amount to service; Old protocol compatibility | HTTP UI, old schema                             |
| MP13 | An incident occurs when the cell phone is shut down and a new one is opened                               | Closed open/resolved I don't have any. POST; New events are reported when they are opened, no re-sends             | Set files, digatch logs, request count          |

Test first: Go adapter/Redis/Synchronize the transmission of tests and achieve product codes; App side does not add a new business liner, protocol and status behavior is by corresponding desktop/cell phone E2E Authentication. E2E First in. manual-review/pending, does not directly claim to have turned or joined the CI. The representative remote workspace test is not a substitute for all SSH/WSL/Docker Real combination.

Indicators distinguish between received, queued, acceded, signored, paired, unknown, no_device, resolved, expired, dedicated, failed; Only real post-recipt statistics delivered/opened. Logs do not contain Token, secret, complete equipment certificates and business body.

### 6.3 Publication and document boundary

(a) Accomplish a new service-end capability and validate the equipment adapter, followed by a grey desktop/control end; Default total switch off. Problem closes mobile_push without changing normal remote control and task execution. Real Devices API Address, secret, by deploying configuration supplements, cannot extrapolate environmental usability from the example.

The local specifications and the flyer retain the same latest act and not historical discussions. (a) Complete the application of the framework door until it is achieved; Run typecheck, Lint, architecture: check --changed against E2E, CLI The changes are also validated according to sub-level requirements. The pure document delivery only checks the format, links, compacts and examples, and does not treat document checks as product validation.

### 6.4 This machine pushes the switch

Sets the generic "phone dispatch notification" to be displayed on the desktop only below the "notify sound". Controls only the service offline push and does not affect remote control WebSocket, desktop system notifications and other desktops.

- The only data source is AppSettings `mobilePushEnabled`Default `true`, the memory set file, which is not synchronized to another device. This post is part of our special coverage Global Voices 2011.
- Main. `send()` Synchronize eligibility, run owner, and after weighting, get the locale and switch in the existing walk settings; Value as `false` Time Record `dispatch skipped reason=user_disabled` No requests. Sets to read the waiting queue, toggle the next event to a new value, and Main does not cache a copy.
- Closes without either open or reported. Resolved solves tags only 24 hours in server to inhibit the entry of a disorderly sequence; No open during the closing period, the tag is meaningless. An open which has been processed by the server does not withdraw.
- Closes eligibility queries and run owner observations; The end of a job that is running after reopening can still be sent. Events during the closure period have been factored in and opened without replenishment.

## Achieving borders

- The qualifying entry is as follows: `GET /api/v1/remote/notification/status`; Passage of the notice `POST /api/v1/remote/notification/events`, remotely and independently use WebSocket.
- Host reuse WindowsHostsessionsIndexObserver, generate events only from line delta; initial/recovery Don't trigger. Current Single Read Summary pendingInteraction; The interactive omission cannot be identified or not present in the summary, and does not claim to cover all that is outside the summary and block it.
- Workspace_id as Workspace identity/path It's... SHA-256, avoid reporting local absolute paths. Host is in real time. running/prewarming ♪ In time, with authority ♪ lastActivityAt (b) Create executing markers; Main binds this mark to the current account number and subsequent events must match; Cut or cut the environment immediately removed, and repeated login notifications with the same account only update eligibility and do not remove it. Main synchronises the owner with weight when the event arrives, before moving to the locale. -Recovery. -Received. running/prewarming , the rest and the deleted session clear. The field is a attribution mark, not a fake. CLI turnId. The operation of the cold snapshot did not begin with the current account binding, so its notification was ignored until a new round was observed to start in real time.
- Finality only from running/prewarming Transfer completedSuccess/error (a) Trigger; Do not modify the system notification for the desktop.
- `mobile-event-push.test.ts` Yes. manual-review/pending; Authentication Auto HTTP WS does not exist for qualification queries, remote controls are opened to create WS, release WS after closing and still exist HTTP Eligibility for notification.
- 5 categories, HTTP Report, Host online delta, account code, Go signature and Redis fincing are covered by orientation tests. Real mobile devices, actual agent-im, all remote workspace combinations and cell phone clicks have not yet been validated; This notification does not modify the original cell phone.

### Send Log

`Host generated → Main dispatch(http_started/skipped) → HTTP receipt(accepted/ignored/rejected/request_failed) → server receive → deliver → upstream result`.

Client Use `[mobile-push]`, service user `mobile push`. By events_id, run_id, session_id and dedup_key. Record classification and association marking only, not recorded JWT, signature, secret, business body. Upstream delived only stated that it was admissible and could not prove that the mobile phone had actually been received.

## Session title, desktop source and notification straight up to

HTTP Could not close temporary folder:%s windows/macos/linux). Host projecting titles from the current session; Main covers the desktop host platform. The title change does not itself trigger the notification. Server clears the title and limits it to 40 UTF-16 Units; Empty values display " unnamed session " / "Untitled review ". In the text, add the text to the text of the event and add the following text: PixCode Remote control. macOS Source, limit 100 UTF-16 unit, do not split Unicode code points. Do not show the item, hostname or task body.

In five Chinese languages, questions need to be answered, an operation awaits your confirmation, a plan awaits your confirmation, a mission has been completed, and the mission has failed. (a) The old event, when it does not have a platform, shows only the source of the product; New fields are not involved in cylindrical, etc. Interactive type click load supplementing interaction_id, other existing identifiers remain unchanged.

Cell phone will only be available pixcode/open_target=Pixcode_remote_control PixCode page. Current environment, target account, source_sid, workspace_id, review_id Cell phone for a certified workspace key (post trim priority, otherwise path) UTF-8 SHA-256 Lowercase hex matching, not using name location, untrusted notification URL. Reuse Existing Remote Control session/selectTask; Do not depend on the task firstscreen list.

```text
Click → Account Access Control → PixCode Source Desktop → Remote Control Connection → Workspace Summary Match → Latest Session Status
        └ Not logged in temporarily └ Unreachable prompt to try again └ The interaction is still pending before locating
```

Single navigation homeer management target for mobile phones, with the latest click to replace the old target; Cuts or exits to cancel the old walk. Keep this one without login PixCode Click, and other notifications remain unchanged; The account does not match the non-automatic cut. Remotely closed does not automatically open, and no cloud copy is added to the desktop offline. Old notifications of missing location fields only enter PixCode The entrance. End-to-end verification of cold/hot start, local/telework area, cut marks, continuous clicks, breaklines, session deletions and resolution interaction. Logs only record associated IDs and results, and do not record the title body or supporting evidence.

Achieving boundaries: current round of reused mobile phones Remote control → PixCode . The remote control session and session page. By real time pendingInteractions.anchorRowId Positioning of existing tool cards, which have been resolved, automatically resolved or are not guessed when the anchor is invisible; Do not add an approval operation button.

HTTP The notification was called by an independent MobilePushController service, and the equipment was attributed to RelayService without passing the RelayService. The current request is for a synchronized call downstream to delete Goroutine, Task Force, exit waiting and retry. The total budget of the desktop is reported in 20 seconds, with a five-second default for downstream. Only upstream processing/reconfirmation of re-entry was accepted; Local duplicate or rule skipped signature; Call failed; Resolved to write successfully accepted only to indicate that the status is synchronized. Timeout does not prove non-send and does not replace dedup_key patches.
