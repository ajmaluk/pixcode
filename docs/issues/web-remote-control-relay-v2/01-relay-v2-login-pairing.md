# 01 - Web Remote Access Relay V2: Connect desktop after cell phone login

**What to build:** Carrying the web remote relay layer from V1 (anonymous registration + 2D) `pass_hash` It's... nonce/HMAC Switch to Challenge Response pixcode-server Relay V2 JWT Register device + one-time connection token). Only V2 is achieved for both desktop and mobile phones; Cell phones must log in with the same account number as the desktop to code or select the desktop from the device list and enter the existing workspace Bridge/ `rpc-frame` The link. Cell phone page continues to be deployed. `/remote/v4`Shit. OSS Version directory is isolated from old version App.

**Blocked by:** Development is not hindered. Production is blocked by four of the "additional statements of external dependence" that were published by the government.

**Status:** ready-for-agent

**Parent:** [Web Remote Control Overview and External Relay Architecture](../../web-remote-control/web-remote-control-architecture.md)

## Statement of issues

- Service Relay V2 is integrated pixcode-server `staging` And it's effective in the test environment, and the V1 entrance is accepted. `relay.disable_v1` Control the legacy path. The client has so far achieved only V1, and all versions of the Web remote control are disabled once the V1 is closed.
- V1 security model is "Get a 2-dimensional code." URL People can control computers: `pass_hash` It's clearly in. URL , is not related to the user identity. The end of the cell phone is not login, and it's not possible to know what my equipment is.
- It's reserved for the cell phone check-in device in April. `/web-remote` The entrance was never really online, and the production and testing environment was redirected to the network by the edge gateway, 404, and the OAuth re-direction was disabled.

## Solutions

- Desktopend must be login before remote control starts (PixCode or account processor pixcode JWT The provider. Use on first startup JWT Registering and sustaining equipment to service-end `device_sid`; One-time application prior to each establishment `role=device` Token, connect. `/api/v1/remote/ws2`.
- Two-dimensional code only. `app_version`,`sid`,`mid`,`name` No more forensic material.
- Turn on the phone. `/remote/v4` After that, access to the gate is prohibited; After the login, yes. `sid` Direct connection to the device, none `sid` is the list of online devices that connect to the last device or display the current account number. Before each establishment `role=terminal` token.
- OAuth, call back straight back. `/remote/v4`(page recognition) `code`+`state`), login to write to the same source localStorage, then jump back to the original with the full parameters URL.
- App Payload, Workspace Bridge, `rpc-frame` Snippets/ACK, recoverable, the version of the simultaneous guard remains unchanged.

## User Story

1. As a desktop user, I would like to open the remote-controlled bullet window on login to get the 2D code directly, so that the sweep will start remote control as before.
2. As a desktop user, I would like to open the remote-controlled bullet window without login to see the "need to login first" hint and login portal to find out why the 2-dimensional code is not available.
3. As desktop users, I hope that the two-dimensional code will no longer contain any secrets so that control of the computer is not disclosed when intercepting or forwarding links.
4. As a desktop user, I hope that the intention to apply "last time on remote control" after restarting is restored so that it does not have to be reopened manually every time.
5. As a desktop user, I want to stop remotely at a clear "need to re-enter" status when the login is not working, rather than post the entire application, so that the remote control can be automatically restored after re-entry.
6. As a desktop user, I hope that remote control will be stopped immediately when the application is posted so that no one can continue to control my computer with the old connection.
7. As a desktop user, I would like to switch to another account to automatically re-register the device with a new account, so that the new account cell phone is not connected to the old account phone.
8. As a desktop user, I would like to switch the endpoint and automatically rebuild the device identity so that the sid from the test environment is not brought to production.
9. As a desktop user, I hope that the remote-controlled bullet window will no longer be "brushed 2D code" so that we do not mistake it as a need to be refreshed to connect the phone.
10. As a desktop user, I would like to be able to send "copy links" to the cell phone so that they can be accessed without the coded conditions.
11. As a mobile phone user, I would like to see the log-in page if it is not entered, and automatically return to the scanner's target device when the log-in is completed, so that the scan can complete the entire process at a time.
12. As a cell phone user, I'd like to use PixCode or account processer login, which corresponds to the login available on the desktop end, so that the account number can be matched.
13. As a mobile phone user, I would like to connect directly to the target device when it is logged in, and no longer go through any medium pages so that it can be as fast as today.
14. As a mobile phone user, I would like to log in and select my computer from the list without searching the remote control page, so that the computer can also be used when it is not around or 2-dimensional code is not convenient.
15. As a mobile phone user, I would like the list to topline and sort the online devices by name, and the offline devices to be invisible, so that we can find a connected computer at once.
16. As a mobile phone user, I would like the device list to be updated manually and automatically when I return to the front desk, so that the computer can be on line as soon as it is on.
17. As a mobile phone user, I would like to turn on the last used computer (if online) automatically when the page is open without parameters so that it can be refreshed or reopened without re-selecting.
18. As a cellular user, I want to select the device after the address bar from the list URL Take the device parameters so that they can be restored directly by refreshing the page or entering from the historical record.
19. As a mobile phone user, I would like to see "the device is not the current account" when I log in with the wrong account number and can switch the account number by one key so that I can know what to do.
20. As a mobile phone user, I would like to be informed when the target device has been removed and can select other devices so that they are not stuck on the wrong page.
21. As a mobile phone user, I hope that the page will be automatically restored when the computer ends briefly and relays are rolling out so that it does not need to be refreshed manually.
22. As a mobile phone user, I would like to take back the login page when the login expires and return to the original location after login, so that the break is minimal.
23. As a mobile phone user, I would like another one to stop reconnecting and to give a clear hint when the connection is taken over so that the two phones do not kick each other around.
24. As a mobile phone user, I would like to go to the list of tasks, the stream of messages, the permission requests, the disconnection, the matching of snapshots to be exactly the same as now, so that the upgrade is not visible to me.
25. As a mobile phone user, I hope that the page after the desktop is upgraded to a new version will prompt me to reload to a matching version so that it does not stop on the expired page.
26. As a security assessor, I hope that the ability of the mobile phone to control the computer is entirely determined by the same account number, so that URL The leak is no longer out of control.
27. As a security assessor, I would like to make a one-time application for token before the establishment of the company, without landings, without logs, so that the evidence is minimal.
28. As a security assessor, I hope JWT Save only in existing documented storage (desktop credential service, cell phone co-source) localStorage) does not enter a two-dimensional code, relay message or set file.
29. As a transporter, I want the new version of the desktop to go only V2, and the old version to continue with V1, so that it can be used as it is. `relay.disable_v1` The rhythm's off V1.
30. As a transporter, I hope that the new mobile page will be published only in a new version of the directory, without covering the pages used by the old App so that it will not be posted on the old version of the Internet.
31. As a transporter, I want the old Docker builder chain removed from the warehouse so that no one misdirects the V2 page to the old single deployment.
32. As transport personnel, I hope that the existing telemetry, such as pairs of successes/failures, will remain unchanged so that the indicators before and after the upgrade are comparable.
33. As a developer, I hope that the testing environment (V2) will be used to connect with the real phone and will not occupy the new official version number.
34. As a developer, I want both ends to have automated tests for fake replays, transports, manager, and front-end devices, so that handshakes, heartbeats and error-processing do not depend on online environment.
35. As a developer, I want a spec and a frame document updated to the final behaviour of V2 so that the subsequent maintenance no longer compares the V1 description.

## Making decisions happen

### A. Scope and compatibility

- The new version of the desktop and mobile page achieves only V2. Delete both ends of V1 transport, HMAC proof calculate, `pass_hash` Storage, and V1 play message type and proof test vectors in shared; Add V2 play message type and device/token HTTP Type of contract, shared.
- Keep your cell phone entrance open. `/remote/v4`. Version isolation dependent OSS Multi-version release: Desktop 2D code to carry itself `app_version`, the gateway takes pages by version of the directory; 3.11.3.0 and earlier App continues to use the V1 page constructed by the respective tag. No double mode, no new `/remote/v5`.
- Delete `/remote`,`/remote/v3`,`/remote/v4` Three Docker build chains (Dockerfile, nginx configuration, build/send/validate scripts, package.json The reference to the old infrastructure repository and its path variables in the command and document; Reservations `/remote/__test__` Test chain and OSS Waterlines. Document indicates that the old deployment was frozen in the last V1 mirror.
- Delete `/web-remote` # The route, the waiting page, `remoteControlToken`/`relayOrigin` Old Bootstrap and its `/api/remote-control/*` (a) Requests; Reuse login page, callback page, Web authentication service, browser Oouth store and Outlook state to decode. The top note of the web remote login design document in April was replaced by this spec.
- Pure client fit, no match. pixcode-server Any changes proposed, all of which are made under the existing status contract.

### B. Desktop end: Login door disabled and device identity

- Log-in decision: existing in evidence storage `pixcodejwttoken`. PixCode and account program met by both programrs.
- (a) A remote-controlled window display "need to log in" when not entered and provide access to the login; No equipment is registered at this time, no connection is made, no internal start-up document is issued.
- Lazy registration: Call the device registration interface when remote control is first activated and login is already in place, and you can't use the device registration interface. `device_mid` Follow the existing desktop deviceMid(uuid, only displaying the use of the gateway to Hashi)`meta.name` is the host name. Enduring `{deviceSid, userId, endpointOrigin}` To AppSettings, no more writing credential.
- Identity binding: If the current login user id or endpoint origin is inconsistent with a durable record or the service is on `auth_init` Back `AUTH_FAILED`, re-registered and made every effort to call the deleted interface to clean the old record (failed, ignored, unblocked).
- Remove V1 legacy directly when entering V2 for first time `deviceSid` Settings and `passHash` Credential, do not move.
- Add a new one-way login notification for renderermain: retrying the "last enabled" target after login has been successful (still requesting window workspace to be synchronized); After loginmain stop current runtime, status `auth-required`, but do not clear the enabled records. Apply without startup JWT, recovery process stopped in `auth-required` Wait for that notification.
- Delete the "upload 2D" button, confirm the window and... `resetPairingAuthorized` IPC; Keep the copy link. IPC Dependence on face-to-face as `authorizeStart`,`startAuthorized`,`stop`,`getStatus`.

### C. Desktopend: Connect to token

- Use it every time you build a connection JWT Call token interface application `role=device` a one-time token; WebSocket Address As `wss://<endpoint origin>/api/v1/remote/ws2?token=<token>&mid=<deviceMid>`. Any failure of WebSocket reapply token, no use URL. Delete `X-Device-ID` Request head.`PIXCODE_WEB_REMOTE_CONTROL_RELAY_WS_URL` Debug to overwrite the reservation and change the syntax to a V2 address; test endpoint continues to map to the test domain.
- `auth_init` Only with `device_sid`,`meta`,`client_ts`No, I don't. `role`;`pair_status_query` No, I don't. `device_sid`;`client_ts` Use Unix seconds.
- Heart beat benchmark 5 seconds, jitter ± 1, ACK Watchdog 15 seconds; Continue Recursive `setTimeout` In addition to the fact that the government is not a party to the law, the government is not a party to the law, and that it is a party to the law.
- `KICKED` Retrying the boundary: a 2 ~ 5 seconds delay and a random change of token reconnect once; We'll be back in 60 seconds. `KICKED` Stop autoreconnection, status `kicked`, external value `session-conflict`.
- Token interface 401 new lien `auth-required`, runtime enter `error` and stop automatic reconnection, do not trigger global logout, do not clear the enabled records. 5x and network error press 1 second, 30 seconds, and a jitter index avoids retrying. `auth_ack` Zero afterward; Other 4xx zirconium `relay-unavailable` Final.
- Desktopmain carried directly with Node Global Fetch `Authorization: Bearer <jwt>` The call device interfaces with the token, does not go through the serviceces process, and does not repeat the 401 global logout on the side of serviceces.

```text
Desktop device state machine (V2)
idle ─start─▶ auth-check ─No JWT─▶ auth-required (waiting for login notification)
   │ └With JWT─▶ registering (no sid/inconsistent identity)─ack─▶ token-acquiring
   │                                                            └────────▶ token-acquiring
token-acquiring ─token─▶ connecting ─open─▶ authenticating(auth_init) ─auth_ack─▶ waiting_terminal | paired
   │ 401 → auth-required (final state, waiting for login notification)
   │ 5xx/network → backoff → token-acquiring
paired/waiting_terminal ─KICKED (first time)─▶ delay 2~5s → token-acquiring
                        ─KICKED (second time within 60s)─▶ kicked (final state, session-conflict)
                        ─ACK watchdog 15s / socket close─▶ token-acquiring
```

### D. Mobile: Login, Select Devices and Connect

- `/remote/v4` \_Other Organiser URL Ham `code`+`state` enters the OAuth rotation; Otherwise read `app_version`,`sid`,`mid`,`name` I'll take it from there. Delete `hash`,`t`.
- OAuth `redirect_uri` Yes. `<origin>/remote/v4`.`app_return_to` The white list is always allowed. `/web-remote` Replace with " allowed " `/remote/v4`(with tail slash) and existing sharing paths; Qurey, let go. `app_version`,`sid`,`mid`,`name`. After the rectification is completed `location.replace` Present. `app_return_to`, press the gateway `app_version` Select the version. Development State `return_to` The transmission mechanism remains in place.
- Log-in door ban: unlogged-in to render the existing login page (provider following the build environment); Login to connect preset.
- Rule of entry: Yes `sid` • Direct connectivity; None `sid` • Read localStorage Recently, the device calls the device list interface to confirm that it is connected online, otherwise the rendering device list page. Connection failure page provides "Select Other Devices" to the list.
- List of devices: pull on entry, refresh manually, `visibilitychange` Go back to the front desk and do not change the question. On-line device tops and press `meta.name` Sorting; Offline device ash, undetectable, displaying `device_mid` Top 8. List page and login page are separate full screen pages before connection, narrow screen broad screens are the same layout, not entered `Root`/ Sidebar shell, following login page style with `pixcode-dark` Default theme, text entry `zh-CN`/`en-US`.
- Use the selected device `history.replaceState` Take it. `app_version`(Reserved original value), `sid`,`mid`,`name` Write back URL, write recent sid to localStorage; Press the Sid key to continue the existing local state.
- Use it every time you build a connection localStorage Medium JWT Applications `role=terminal` Token, connect. `wss://<origin>/api/v1/remote/ws2?token=…&mid=…`(`mid` Remove URL of the list of parameters or devices `device_mid`).401 Clear local sessions, return login pages, `app_return_to` Keep Current Complete URL.5xx/The network error follows the current 500 msx2n limit of 10 seconds to retreat.
- Error map: `auth_init` Back `AUTH_FAILED` ♪ New failure reason `device-not-owned`, the failed page provides "toggle account" (to return to login page after login and retain return address) and "to select other devices" actions; `WRONG_PARAM` → `invalid-mobile-connection`;`DEVICE_OFFLINE` Recover the existing grace; `KICKED` Retry policy with desktop, double `KICKED` → `session-conflict`;`INTERNAL` Retention of existing retrievable disposals.
- Heart beat, watchdog, `client_ts`,`auth_init`/`pair_status_query` fields are consistent with the desktop.
- bootstrap-request/response, workspace-list, workspace-bridge-open/ready, rpc-frame/ack,`mobile-view-state-update`, version of synced guard, replayable restoration order is unchanged.

```text
First time entering via mobile phone (V2)
Open /remote/v4?app_version&sid&mid&name
  ├─ Contains code+state ─▶ Callback page replacement token → localStorage → replace(app_return_to)
  ├─ No JWT ─▶ Login page ─▶ OAuth (redirect_uri=/remote/v4, state.app_return_to=current URL)
  └─ With JWT
       ├─ There is sid ─▶ Apply for terminal token ─▶ ws2 ─▶ auth_init(sid) ─▶ auth_ack
       │ └─ AUTH_FAILED → device-not-owned failure page
       └─ No sid ─▶ Is the latest device online? ─Yes─▶ Same as above
                                  └No─▶ Device list page ─Select─▶ replaceState(URL) ─▶ Same as above
auth_ack(matched) ─▶ bootstrap-request ─▶ version guard ─▶ workspace-bridge-open ─▶ existing link
```

### E. Deployment and coordination

- Cell phone page passed by already available. OSS Multi-version flow line to `/remote/v4/<version>/`, the page route remains `/remote/v4`. Desktop 2D path selection logic (3.4.0 with v4) remains unchanged.
- Convergence phase branch remains in root `package.json` Version `3.13.0`♪ With ♪ OSS Test flowline over the test environment `3.13.0/` Contents; Desktop dev takes test endpoint. Local QuickInverted Development `return_to` Forward to read the same source once the test domain name is logged in localStorage. The testing environment is still using 3.13.0 V1 desktops, which colleagues cannot match during this period, to be informed.

### F. Documentation

- New `docs/web-remote-control/relay-v2-pairing.md` Registered/token/Handshake Scheduling, Transport Status Machine, KICKED There's a retest. `auth-required`/`device-not-owned` Semantics, acceptance scenes and known limitations.
- Change sections of the architecture document to V2 and link to new documents, remove the V1 and Docker deployment paragraphs; `remote-v4-static-deployment.md` Delete Docker Link Description, Save OSS Synchronize with the version; `web-remote-login.md` Renumber as `/remote/v4` The V2 entry door is closed.

## Testing decision-making

- Good tests only observe outside behavior: what news is on the line of Relay? HTTP What parameters are the interfaces called, runtime status/failure What's going on out there, what's going on on the page, what's going on? URL/localStorage Turned into something. No assertion of private status or timer handles.
- The only additional test kit is ** fake play V2**: equipment registered/list deleted within process, issued by Token HTTP Processors and `/ws2` WebSocket Server, organized `auth_ack` It's... `pair_status`,`KICKED`,`AUTH_FAILED`,`DEVICE_OFFLINE`,`INTERNAL` and HTTP 401/5xx. Desktops are shared with mobile phone tests. Precedent: Existing transfers at both ends play replay with local WebSocketServer.
- The main line of the desktop is the manager open interface: injection of real V2 transport, fake play, false proof-reading and false login status notifications, covering unlogged denial, lazy registration and durability, user/endpoint change re-registered and deleted as much as possible, `AUTH_FAILED` Re-registration, token 401 `auth-required` I don't know if I'm working on it, I'm checking it out, I'm going to log in and I'm going back in, and I'm going to go back to 2D. URL Form, `KICKED` There's a re-testing of the external status. Precedent: Manager External Relay Test. Heart beat 5 seconds/jitter/watchdog 15 seconds, `client_ts` seconds, `auth_init` fields, `pair_status_query` Fields, avoidance sequences, etc. Line details are covered with make timers in the transfer test for fake play. Precedents: Two-end translation tests, shared heart rate tests.
- The main end of the phone is a pre-connection layout module that is extracted: login, device interface, location/history/localStorage & & & & & & & & & & & & & & & & & & & & & & & & & & & & & & & & & & & & & & & & & & & & & & & & & & & & & & & & & & & & & & & & & & & & & & & & & & & & & & & & & & & & & & & & & & & & & & & & & & & & & & & & & & & & & & & & & & & & & & & & & & & & & & & & URL Write back, 401 log back and keep return address, `device-not-owned` Actions. Precedents: web route, cause of failure, Bootstream shell and lifecycle test. The test for fake replay is the same as the desktop.
- Shared: Two-dimensional code URL Build/ parsing (none) `hash`/`t`,`sid` Optional, run-time validation of V2 message type, OAuth state white list and query release. Precedents: Shared web review control test, Web authentication test.
- UI Receiving and Inspection: 06 Device List Page is the only completely new page before it is realized `relay-v2-pairing.md` Attached text line frames and file sheets (page header and account-to-account entry, list item layout, online identification, offline ash, empty, refreshing button drop point) which are then confirmed by the user; 03/04/05 Adds or subtracts only on existing bullet windows, login pages, and failed pages, with new files listed for confirmation when the ballot papers are first in line. All votes that touch UI provide a screenshot matrix when they are achieved: desktop is a shallow theme x zh-CN/en-US(04%) E2E The cell phone is a narrow/wide screen x a shallow theme x zh-CN/en-US(Reference) `packages/web/test/e2e/remote-control/transport/manual-review/pending/remote-version.mjs` Adds an example of a pending screenshot, which is not automatically corrected.
- Desktop E2E Only add a new article: "The opening of remote-controlled window displays when login is not available, and main does not initiate any registration or relay connection", press E2E Workstream skill new and positive.
- Real acceptance is performed manually in the test environment and is written into the new document: the first scan login, log-in direct connection, uncoded device, account mismatch, another mobile phone take-over, desktop log-out/entry, relay rolling `KICKED` Restore.
- Required Authentication Press AGENTS:`pnpm typecheck`,`pnpm lint`,`pnpm architecture:check --changed`, single and new impact measurements E2E.

## Outside range

- Multiple windows each initiate remote control sharing of the same device identity, resulting in kick-backs; Keeps the status quo and records the risks only in the document.
- (b) Cell phone end delete devices, renaming devices, device management pages; Desktop end "Re-register this device" barrier entrance.
- Any pixcode-server Change (distinction) `KICKED` Missing, persistent offline equipment with owner `meta`,`client_ts` (c) Unit description.
- V1 Closed Time and Time `relay.disable_v1` Switching; Compatibility maintenance for old version App.
- Remote control capabilities of unlogged users; Divide PixCode, access outside the account program.
- Gateway, ESA, OSS The infrastructure changes themselves (only in this spec list list are the requirements and acceptance methods).
- (a) Telemetry of additional protocol version dimensions; `WebRemoteControlStatus` to clear historical fields that are not relevant to this event; `/remote/__test__` Linking and sharing pages.

## Supplementary explanation

### External dependence (constructing production release and development)

| Item                                                                                                                                | Attribution                                               | Status                                                                                                                                           | Method of acceptance and inspection                                                        |
| ----------------------------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------ | ------------------------------------------------------------------------------------------ |
| Production pixcode-server Deployment V2                                                                                             | Service                                                   | `pixcode.uthakkan.in/api/v1/remote/token` returns 404                                                                                            | No interface available JWT returns 401                                                     |
| Production gateways will `/api/v1/remote/ws2` Exactly forward to V2 play, device and terminal press `mid` Same example              | ESA/Aliyun Gateway Maintainer                             | Current Press `/api/v1/remote/ws` Prefix to V1 Processor (return 400)                                                                            | No token returns 401; The same `mid` Two ends with stability.                              |
| Production gateway press `app_version` Remove OSS `<version>/index.html`,`/remote/v4/<dir>/<path>` Take the corresponding directory | ESA/Aliyun Gateway Maintainer                             | The test environment is in effect; Production returns the same index for all versions. `/remote/v4/3.13.0/release-manifest.json` Back index.html | The manise returns JSON; Different. `app_version` Returns the respective version resources |
| Oouth, register on the white list. `https://pixcode.uthakkan.in/remote/v4` and `https://pixcode.uthakkan.in/remote/v4`              | and PixCode, account program OAuth provider communication | Not started                                                                                                                                      | Test environment completes a real login jump                                               |

Old infrastructure warehouse no longer carried pixcode.uthakkan.in , this task does not change anything.

### Issuance order

Two rules for the production service V2 gateway White List Cell phone page to publish a new version of the directory Desktop App with the version number. Manually past job does not run before the gateway supports the version directory.

### Known Limits

- Use old links saved before upgrade (old) `app_version`.............................................................................................................
- Service-to-departure device does not return `meta`, the offline device in the list can only be shown `device_mid` Snippets.
- Service-to-service to Replace and Losser sent `KICKED`, the client retrys the compromise with a bounding; The service can return "receive or stop" if it separates the wrong code later.

### Relation to the rule of precedence

- Desktop `desktop-continuous` With a cell phone. `web-remote-replayable` the restoration of borders, workspaceIdentity/workspacePath Separation, relay not parsing business payload, Main not held task/stream The status, etc., of the existing constraints is maintained in full.
- One-time internal start-up document, IPC You're gonna have to rely on face-down. `resetPairingAuthorized` I'm sorry, but I'm not sure if I'm going to do this. XSS The description of the compensation boundary remains valid.

## Acceptance and inspection standards

- [ ] Unlogged desktop opens remote-controlled bullet windows: displays required to log in, does not register the device, does not connect relays, does not have a 2-dimensional code.
- [ ] Login first initiated: registration completed and sustained `{deviceSid, userId, endpointOrigin}` Two-dimensional code. `/remote/v4?app_version&sid&mid&name`, not `hash`/`t`; V1 Legacy sid/passHash Cleared.
- [ ] User or endpoint change, `auth_init` Back `AUTH_FAILED`\_: re-registration and efforts to delete old records; The deletion failed without prejudice to the start-up.
- [ ] I'm not sure if I'm going to be able to do this. `auth_init` None `role`,`pair_status_query` None `device_sid`,`client_ts` For seconds, heart rate 5 seconds 1 seconds, 15 seconds. ACK Reconnection.
- [ ] Token 401: Status `error`/`auth-required`, stop reconnecting, do not log out, record-keeping is enabled; Auto-restore after login notification. Logout Notification: Runtime Stopped `auth-required`.
- [ ] `KICKED`: the initial delay of 2~5 seconds for token reconnection; Second stop in 60 seconds and report `session-conflict`.
- [ ] Cellular tape. `sid` Unlogged: Login Page Oouth Back `/remote/v4` Retaliation mode. URL Directly connected. Logged in. `sid`: Direct connection.
- [ ] No cell phone. `sid`: the latest device is connected directly online, otherwise the list page; Lists are sorted by name on the online top, out-of-line ash is invisible, and manual and back-to-front refreshing is supported; After Selection URL Rewrite and refresh to recover.
- [ ] Cell phone. `AUTH_FAILED`:`device-not-owned` The failure page contains "toggle account numbers" and "select other devices"; 401: Back to login page and back to square one after login URL.
- [ ] After entering chats, Bootstream, Bridge, `rpc-frame` This is the first time that the security guards have been able to perform their duties in the same way as they did before they were upgraded.
- [ ] Repository no longer contains v2/v3/v4 Docker build chains and quotes from removed infrastructure; `/remote/__test__` and OSS Waterlines are available; Both ends of V1 code and shareV1 type deleted.
- [ ] New documents and three existing documents are updated to final behaviour; The monthly log-in design document notation has been replaced.
- [ ] typecheck, Lint, structural check, impact single, new E2E Adopted; The acceptance and acceptance steps for testing the environment have been documented.
