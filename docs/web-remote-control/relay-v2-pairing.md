# Relay V2 Shared Compacts and Matching

Definitions for this page [Relay V2](../issues/web-remote-control-relay-v2/01-relay-v2-login-pairing.md) The final sharing of contracts, connecting behaviour and receiving and inspection boundaries. Desktops only use V2 for desktops, cellular phones and sharets.

The contract is based on: pixcode-server `origin/staging` Submit `5a947caea3a022b12b5d051ef25c807952feefa7` It's... `docs/remote-relay.md`,`internal/domain/relay_v2/proto.go`,`service.go` and `internal/interfaces/web/{dto,controller}/remote_v2.go`. HTTP The request and WebSocket message are verified using strict field verification, and it is prohibited to accidentally send V1 fields to V2; HTTP The following compatibility verifications were used in response. Server Go JSON Decoding itself may ignore redundant fields.

## HTTP Contracts

All interfaces used `Authorization: Bearer <jwt>`, the user comes from the context of the login. Successful Envelope As `{code: 0, msg: string, data: T}`; Could not close temporary folder:%s `{code: nonzero integer, msg: string, data?: null}`, HTTP Not 2xx, maybe not. JSON Text.

HTTP Responding to allowed service-end additions: registration, list, deletion and token 's success/fail envelope, and device recording, device `meta` and token data objects, ignores and removes the unknown field from the return value when parsing. `logid` The metadata that are not used by the client are not listed separately in the schema and do not limit its type; The client does not need to be published with the new field of the service. The mandatory content, type and value constraints of declared fields continue to be verified. `code !== 0` It's still a failure. New field compatibility does not mean missing device SID, illegal token or wrong business state is acceptable.

Receiving and inspection: responding to the addition of top-level tracking fields, equipment properties, `meta` Desktop registration/token and cell phone list/token continue successfully and only return declared fields when attribute or token attribute; Failed when business fields are missing or type errors exist. HTTP The request and the WebSocket field verification are not influenced by this strategy.

| Method and Path                     | Request                                                  | Success Data                                            |
| ----------------------------------- | -------------------------------------------------------- | ------------------------------------------------------- |
| POST `/api/v1/remote/device`        | `{device_mid: string}` non-empty, maximum 128 characters | Equipment records                                       |
| GET `/api/v1/remote/device`         | No body, no query parameters                             | Device log array for current user                       |
| POST `/api/v1/remote/device/delete` | `{device_sid: string}` non-empty, maximum 128 characters | `null` Or omit the data                                 |
| POST `/api/v1/remote/token`         | `{role: "device" \| "terminal"}`                         | `{token: string, expires_in: Positive integer seconds}` |

The device is recorded as `{device_sid, device_mid, online: boolean, created_at: UnixSecond, meta}`.`meta` Yes. `{name?: string, platform?: string, version?: string}`; Offline `{}`. Registration not accepted `meta` same as MID Every time you register, you get new. SID. We can only remove our offline devices, after they've been deleted. SID Could not close temporary folder:%s Delete Existing SID Success, etc.; Remove an alien account device back HTTP 200,`code: 1006`,`msg: "no permission"`; Remove online device back HTTP 400,`code: 3005`,`msg: "wrong status"`. The caller must be checked simultaneously HTTP Status and operations `code`. Request parameters for illegal return HTTP 400,`code: 3001`,`msg: "parameter error"`.

Token is the 22 character of 16 random bytes Base64URL without encoding, binding users and characters, not binding SID; Issuance tape `Cache-Control: no-store` 60 seconds. Before WS Upglade atom consumption, failed to resume, re-apply for reconnection. Expiry does not affect established connections. JWT/token Do not enter two-dimensional code or business message.

## WebSocket Compact

Access. `/api/v1/remote/ws2?token=...`, can carry a gateway route pointer `mid`. Missing, invalid, expired or duplicated token returns 401 before promotion. Accept only JSON text, single message maximum 1 MiB.

| Direction          | Message             | Fields                                                                                           |
| ------------------ | ------------------- | ------------------------------------------------------------------------------------------------ |
| Client relay       | `auth_init`         | `device_sid`(not blank, up to 128) UTF-8 bytes, optional `meta` Options `client_ts`; None `role` |
| Client relay       | `pair_status_query` | Optional `client_ts`; None `device_sid`                                                          |
| Client relay       | `data`              | Yes, I must. `payload`(Absolutely) JSON)........... `client_ts`                                  |
| Relay Quick Client | `auth_ack`          | `device_sid`,`terminal_sid`,`pair_status` Options `server_ts`                                    |
| Relay Quick Client | `pair_status_ack`   | `terminal_sid`,`pair_status` Options `server_ts`                                                 |
| Relay Quick Client | `data`              | `payload` Options `server_ts`; None `client_ts`                                                  |
| Relay Quick Client | `error`             | `code` Options `message` Options `server_ts`                                                     |

`terminal_sid` Allow empty strings or defaults: auth of device ACK Empty, terminal auth ACK It's distributed. SID; Query ACK Right end term SID♪ And push ♪ ACK It's empty. `pair_status` Only `waiting | matched`. Error code only `AUTH_FAILED | WRONG_PARAM | KICKED | INTERNAL | DEVICE_OFFLINE`.

Time stamped to a non-negative integer Unix sec (not exceeding the end of 9999 A. D., no millisecond value) without participation in the authorization. V2 Heart beat benchmark 5,000 ms, jitter ± 1,000 ms, ACK deadline 15,000ms; Heart beat delay helper default is V2 constant and the V1 default is no longer reserved.

```mermaid
sequenceDiagram
    participant D as desktop device
    participant R as relay (unique device/token/connection owner)
    participant T as mobile terminal
    D->>R: JWT + POST device → SID
    D->>R: JWT + POST token(role=device)
    D->>R: ws2(token) → consumption token → auth_init(SID, meta)
    R-->>D: auth_ack(waiting)
    T->>R: Same account JWT + POST token(role=terminal)
    T->>R: ws2(token) → consume token → auth_init(SID)
    R-->>T: auth_ack(matched)
    R-->>D: pair_status_ack(matched)
    D->>R: pair_status_query(client_ts seconds)
    R-->>D: pair_status_ack(server_ts seconds)
    T->>R: data(payload, client_ts)
    R-->>D: data(payload, server_ts)
```

Status attributed: fake relay owned separately, unconsumpted token, connected to `(SID, role)` Currently owner. Validation of attribution, replacement of role old owner, dispatch `KICKED` And shut down the old connection; The old connection close cannot remove the new owner. Uncertified Not Issued data/query, repeat authentication or illegal field closes the connection. Notification of equipment disconnection `waiting`,`DEVICE_OFFLINE` and shut down; Disconnection only for notification `waiting`. Data sent only to the same SID , do not read user/equipment information in the Payload.

Relay does not maintain a task, workspace, sstream or have submitted input; Desktop `desktop-continuous` With a cell phone. `web-remote-replayable` # The city #snapshot/gap The border is restored to the same.

## Two-dimensional final contract.

`buildWebRemoteControlExternalQrUrl` Only accept V2 `sid`,`mid`,`name`,`app_version` (a) Route tips, all available; Output clear base URL Residual `hash`/`t`.

`parseWebRemoteControlExternalQrParams(params)` Only V2 parameters are returned, blank parameters are treated defaultly, and no arguments allow access to the device list. The tape. `hash` or `t` , the old link returns the nuld, there is no V1 overload or the parsing back. Share V1 message type, proof vector and heartbeat constant deleted; Heart beat helper defaults on V2 with 5 seconds ±1 seconds.

## Common break play

Organisation`packages/shared/test/fixtures/fake-relay-v2.ts`, independent test subpath `@pixcode/shared/testing/fake-relay-v2`. Import only in the Node test process, not exported from the production of shared root entry, not introduced into the browser bookle HTTP or `ws`. Real Loopback HTTP/WS Serviceable Node `ws` With Browser WebSocket API Compatible client.

`createFakeRelayV2({users: {testJWT: userID}, now?, onHttp?, onMessage?})` Back `httpUrl`,`wsUrl`,`httpCalls`,`messages`,`sendError(target, code)`,`disconnect(target)` ♪ And walkin' ♪ `close()`.`now` returns milliseconds; tagetable `connectionId`,`deviceSid`,`role` Filter. `onHttp(call)` Back `{status, body?}` or `{networkError: true}`;`onMessage(record)` Back `{pairStatus}`,`{error}`,`{disconnect: true}` or `{drop: true}`(Excludes this Article, does not change the connection status, does not release) ACK) returns the empty value for normal behaviour. The test must be in the cleanup phase. `await relay.close()`.

Test control support for injection as requested. HTTP 401/5xx/Network disconnected, press connecting roles and SID Organization auth/pair ACK Status (includes discarding) ACK For the watchdog test, injection of random protocol error, active closure. Every time. HTTP The call and every WS message are stored in the memory of the assertion (including illegal information) and the test documents do not contain logbooks.

Capacity boundary: Provide registration/list/offline deletion, user isolation, one-time token/Expiry, assurance/matching/replacement, data penetration, error injection and clean-up. Use Test JWT Map user, do not authenticate JWT/OAuth, do not simulate Redis, multiple examples own TTL IP Ban, TLS, gateway mid route, automatic Ping/Authentication of time-out or customer-to-client reconnect strategy; These still need to be followed up with the transfer tests and online connections. ACK The status cover changes the response only and does not forge an end-to-end connection or business status.

## Receiving and inspection stitches

- Shared Public Parsing Function: Invalid wire/HTTP Samples, illegal fields/types/time units, V2 2D code and old proof parameters rejected, V2 heart beat parameters.
- False Relay Real HTTP/WS Registration/list/deleting, cross-user rejection, one-time token and validity, old roles replaced, close, two-way transparent route, heartbeat ACK, all error codes/disconnections/HTTP The bug and call record.
- Node `ws` A pair of transfers each with global standards WebSocket; Do not replace desktop/cell phone production translate or real E2E.

## Desktop life cycle (03)

Main manager is the only owner of the device identity and window runtime; AppSettings `webRemoteControlRelayV2Device` Save Only `{deviceSid, userId, endpointOrigin}`. First start to clear V1 `webRemoteControlExternalRelayDevice` and `web-remote-control:external-relay:pass_hash` credential; V2 doesn't write credential. JWT Reads the current account only loaded from the existing primary reading entrance, without going through the network layer of the servicees process and without triggers for logout.

```mermaid
sequenceDiagram
    participant UI as Renderer
    participant M as Main manager
    participant S as AppSettings / credential
    participant D as Device V2 transport
    participant R as Relay V2
    UI->>M: authorizeStart → startAuthorized (one-time internal ticket)
    M->>S: Read current user/JWT, clean V1, read V2 identity
    alt no JWT
        M-->>UI: auth-required (no registration, no connection establishment)
    else identity is missing or user/endpoint changed
        M->>R: Try to delete the old SID (only the same origin carries the current JWT)
        M->>R: POST device {device_mid}
        R-->>M: new device_sid
        M->>S: Save SID / userId / endpointOrigin
    end
    M->>D: start (inject token acquisition and re-registration functions)
    D->>R: POST token {role: device}, Bearer JWT
    R-->>D: one-time token
    D->>R: ws2?token&mid → auth_init {device_sid, meta, client_ts seconds}
    R-->>D: auth_ack waiting
    D-->>M: waiting_terminal
    M-->>UI: running + /remote/v4?app_version&sid&mid&name
    loop every 4~6 seconds
        D->>R: pair_status_query {client_ts seconds}
        R-->>D: pair_status_ack waiting / matched
    end
    opt auth_init AUTH_FAILED (can be restored at most once during the same startup)
        D->>M: Request re-registration after closing the old socket
        M->>R: Try to delete old device → Register new device
        M->>S: Update identity
        D->>R: new token → new socket → auth_init
    end
```

Register interface only accepted `device_mid`; Hostname passes. `auth_init.meta.name` Reported (based on 02 confirmed service-end contract). Do not send new fields to old domains while crossing endpoint JWT, so the old record was deleted; Unauthorised deletion of the same account exchange failed to block registration.

When registration is successful but local identity is not saved, manager tries to delete the newly registered new SID, record real saving errors and use them as non-retestable `relay-unavailable` End this start, retain `error` Status. Compensation for the failure to delete only records warnings, still ends the start-up and does not enter the network to avoid registration; Old local identity and enabler intent are not covered by failed writing. The Internet 5xx continues to elude us. `AUTH_FAILED` The agreement to resume at most once on the same commencement remains unchanged.

```text
Before repair: relay registers a new SID → fails to save locally → transport retreats according to the network → registers a new SID again
After repair: relay registers a new SID → fails to save locally → tries its best to delete the new SID → cannot retry error
```

This border is in the main until it is registered and connected, only has the equipment identity and remains unchanged shared-host Attachment, Desktop `desktop-continuous` Or a cell phone. `web-remote-replayable` It's... stream/snapshot/queue Semantics.

```mermaid
stateDiagram-v2
    [*] --> idle
    idle --> connecting: start / get new token
    connecting --> authenticating: WebSocket open / auth_init
    authenticating --> waiting_terminal: auth_ack waiting
    authenticating --> paired: auth_ack matched
    waiting_terminal --> paired: pair_status_ack matched
    paired --> waiting_terminal: pair_status_ack waiting
    waiting_terminal --> connecting: no ACK in 15 seconds / disconnection / random 0~1.5 seconds for the first time
    paired --> connecting: no ACK in 15 seconds / disconnection / random 0~1.5 seconds for the first time
    authenticating --> connecting: AUTH_FAILED / Register again
    connecting --> connecting: network or 5xx / exponential backoff
    paired --> connecting: first KICKED / random 2~5 seconds
    waiting_terminal --> connecting: first KICKED / random 2~5 seconds
    connecting --> error: HTTP401 auth-required / other 4xx relay-unavailable
    paired --> kicked: KICKED for the second time within 60 seconds
    waiting_terminal --> kicked: second KICKED within 60 seconds
    error --> idle: stop
    kicked --> idle: stop
```

Transport exclusive socket, number of retries and timers; Shared helper for heartbeat control, waiting/matched Map and border retest. First Access SID and AUTH_FAILED The subsequent mandatory re-registration is carried out through the manager identity analysis, and serial registration and identity permanence remain exclusive to manager; The first registration also includes a withdrawal, cancellation and a 30-second first waiting period for transport. Re-samp each wheel 5 seconds 1 seconds, 15 seconds ACK Watchdog independent timer; Handshakes also have 15 seconds deadline. Disconnection and HTTP Network 5xx is an index ejection from 1 second, jitter ± 20%, max. 30 seconds. `auth_ack` Zero; First reconnection after the connection has been established is waiting in 0~1.5 seconds. kicked, manager external in 60 seconds. `error/session-conflict`. More than the window allows the next horizon to resume. Close the old connection before applying for a new token; Generation and AbortSignal discard stop/The result of an out-of-date walk after restart.

### We'll split up again.

One-time application for each reconnection. Relay instance restart, card death, or batch down `DEVICE_OFFLINE` / `INTERNAL` At times, a large number of computers and hand opportunities are cut off simultaneously. If they reconnect at the same time, the token interface and ws2 will receive all requests at the same time.

The rules are shared `WebRemoteControlV2RetryPolicy` Execute, each case of transfer is unique:

- Copy that. `auth_ack`(includes waiting) or watched, indicating that the connection is established: withdraw from zero and next re-link is marked as dispersing.
- Spreading and reconnecting within [0, breakout window], evenly and randomly waiting, with 1.5 seconds of windows shared at both ends. (b) Use only once; This failure returned to the original retreat curve (computer 1 second x 2n, max 30 seconds); Cell phones 500 ms x 2n, maximum 10 seconds; 20% of average.
- Application: Broken, handshake timed, heart beat, 15 seconds. ACK,`DEVICE_OFFLINE`,`INTERNAL` Triggered the reconnection.
- Not applicable: The user-activated connection, i.e., the computer starts, the mobile phone opens the page and returns to the front desk, starts immediately as it is. `KICKED` Still random 2-5 seconds; `AUTH_FAILED` Re-registration is still immediate.

```text
The relay instance restarts at t=0, and N devices are disconnected at the same time.
Computer: 1st time U(0,1.5 seconds) ─Failure → 1 second ±20% → 2 seconds ±20% … Max. 30 seconds
Mobile phone: 1st time U(0,1.5 seconds) ─Failure → 0.5 seconds ±20% → 1 second ±20% … Maximum 10 seconds
Desktop 3 seconds mobile phone disconnection grace ├───────────────┤ The first reconnection at both ends + the connection time must fall within it
Request peak value ≈ N / window width. It turns out that the first time the mobile phone is only 0.2 seconds wide (0.4~0.6 seconds), the computer is 0.4 seconds wide (0.8~1.2 seconds)
```

Window take-up value: the upper limit is the 3-second limit for the break-up of the cell phone (the limit is the limit for the limit).[CR-01](./web-remote-control-architecture.md#cellular-terminal-owner-and-recycling-cr-012026-10-22)).(a) Any end break at the time of pairing, the desktop is counted 3 seconds from this moment; Three without seconds re-chatted, and then the end of the phone terminal. PTY, and make Bridge invalid. So the first time the two ends waits together with token, WebSocket and authentications must be less than 3 seconds. Window takes 1.5 seconds and allows 1.5 seconds of connection to take time (or about 1.8 seconds for retreat). It's been taken for 10 seconds, for 5 seconds, estimated by 0.5 seconds of connection time, that a cell phone is cut off by about 50 per cent, a computer is cut off by 75 per cent, relay is restarted by about 88 per cent, which is beyond the width limit. 1.5 seconds is much smaller than a cell phone. `DEVICE_OFFLINE` 15 seconds width and 30 seconds waiting period. Only the first break: when relay is short-lived, the first splits the device, then re-trying in the original curve and recovery times do not double the window.

HTTP401 Set `auth-required` and stop the automatic reconnection; Other 4xx, invalid response or repetition AUTH_FAILED Set `error/relay-unavailable`.(b) Retain the last active intent, neither log out nor clear the active record; The login notice is restored as in the following section. 2-D code available after auth_ack and updated after re-registration SID; JWT/token Do not enter status or log. 30 seconds to call for the first time and to report after the time has elapsed failed and to retain to restore runtime, backstage retreat continues and the user stops to undo the startup.

401 Disclaims only the use made when initiating the request JWT. When token or registration requests return 401, manager rereads the current login: same account, same endpoint JWT Replaced (e.g. request to re-enter while in transit), this time 401 by retryable network error, changeport back and use new JWT Reapply, no entry. `auth-required`; JWT Unchanged `auth-required`; The account number or endpoint is changed using the existing identity change process.

```text
Before repair: Old JWT request in transit → Log in again with the same account (signed-in has been processed) → Old request 401 → auth-required, a second login notification is required
After repair: Old JWT request in transit → Log in again with the same account → Old request 401 → Current JWT is different → Back off and try again → New JWT token → Pairing recovery
```

Rederer can only rely on face. `authorizeStart/startAuthorized/stop/getStatus`; Refresh 2-D buttons, confirm bullet windows, platform methods IPC Delete, no new UI file. Desktop continuous and mobile business owner, workspaceIdentity Segregation, snapshot/gap With the backnowred replay unchanged.

## Desktop Login Door Disable and Restore (04)

`auth-required` Means remote control waiting for application login: do not show 2D code or copy links, do not register devices, do not apply token, do not connect relay, do not create host, remote session or Agent runtime. Blast window login button closes remote-controlled bullet windows and reuses existing ones `requestLoginEntry`. It's not the global Oouth logout; HTTP 401 Only stop remote control.

| Contents     | zh-CN                                                                                                                                         | en-US                                                                                   |
| ------------ | --------------------------------------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------- |
| Title        | Need to login first                                                                                                                           | Sign in required                                                                        |
| Annotations  | You can use remote control on your mobile phone when you log in. Cell phones and computers are required to log on to the same account number. | Sign in to control this computer from your phone. Use the same account on both devices. |
| Login button | Login                                                                                                                                         | Sign in                                                                                 |

This is the case for the realization of promissory notes and the visual examination of the receipt of documents. The main process manager is the only owner of remote run and restoration; The fact remains that there is no real source of data. After completion of login certificates in or logout clean-up in the session queue, by `onDidChangeSession` Release `signed-in | signed-out`, pre-generated provider clean-up, settings refresh and UI user projector update. Cancelled or rolled back login, uncleaned logout unpublished completed events; Re-accreditation of the same account was also issued. Subscription to the event, one-way from the existing one IPC Send Strict `{state: "signed-in" | "signed-out"}`, do not carry JWT, user or workspace; Local session resumes with an initial state. Main check payload and send window, login notice only triggers readout credit and does not authorize device registration.

```text
Before repair: Clear credentials → Failed to update provider/settings → UI user is not cleared → Missed logout → Old remote control is still connected
After fix: OAuthService Credential Clearing → Session Events → renderer IPC → Main Disconnect/attachment
                            └→ provider/post-setting processing (failure is still reported, session events are not revoked)
Log in with the same account: Credential writing → Session event → Main Reread the credentials and restore; do not wait for the UI success count to change
```

Returning Overwrite: Login after pairing, Main is converted even if the creation processor cleanup or UI settings failed `auth-required`, closes the old WS and releases the attachment and keeps the last access record; The same account can be recertified even if the settings fail to refresh. Event Subscription Release on Root Unmount, Normal Web/Mobile phone platforms do not subscribe to desktop session announcements; continuous/replayable The operation has resumed at the same time. Multiple window restoration abnormalities are outside the scope of this section.

```mermaid
sequenceDiagram
    participant O as OAuthService/credential (via renderer IPC)
    participant M as Main manager
    participant W as already has a window workspace
    participant R as Relay V2
    W->>M: synchronize workspaceIdentity/path + current remoteSessionId
    M->>O: Read JWT
    alt no JWT
        M-->>W: auth-required, retain the last enabled target
    end
    O->>M: signed-in (credentials have been written)
    M->>O: Reread JWT
    alt has JWT and enabled target exists, workspace is synchronized
        M->>R: Register/reuse device → token → WS
        M-->>W: running / active
    else workspace has not been synchronized yet
        M-->>W: idle, waiting for subsequent synchronization; no workspace is created
        W->>M: Retry recovery after workspace sync
    end
    O->>M: signed-out
    M->>M: Invalidate the old recovery results, abort is to be started, release all window transport/attachment
    M-->>W: auth-required, keep enabled records
```

Commencement/connection life cycle binding for each window `{userId, endpointOrigin}`. After rereading the certificate in the login notification, if the identity changes, the Main cancels all mismatches to start operations and connect/attachment and then resumes with the enabled target. New notices of arrival during identity reading may invalidate old readings; The late result of the old account cannot be allowed to overwrite the new connection. Repeated notification of the same account is not reconnected.

```text
Before repair: A connection → Login B → Only check JWT existence → A connection is still accessible
After repair: A connection/to be started → login B → main deactivate the old generation → B registration/connection
First registration: runtime/first waiting period → identity resolution → network failure → transport backoff → retry
```

The same process identifies only once the last target for implementation; Duplicate login notifications cannot be duplicated. Old hierarchical recovery after logout, manual stoppage or window destruction shall not be restarted. Manually stop the clean-up enabled records and follow-up logs do not revive them. A candidate whose window has been synchronized must always be kept, even if no runtime has been created; `SyncWebRemoteControlWorkspaces` Always publish complete local and remote snapshots (including empty list deletions) and remote recovery no longer consumes only local paths `SyncWindowTabs`; Remote target use workspaceIdentity Match and use the process to synchronize remoteSessionId. None JWT Keep waiting and do not mark failure as restored.

Desktop `desktop-continuous` And the phone. `web-remote-replayable` # The city #snapshot/gap, host attachment remains the same. Accept and accept the manager public interface + variable false login source + real loopback play, IPC Schema, window rendering; Desktop E2E Override login-free opening window, zero remote control HTTP/WS and PixCode Light/Dark × zh-CN/en-US Cut-off.

## First time mobile phone access and recovery (05)

Pre-formatting only has access to the process. `BrowserOAuthCredentialRepo` / `WebAuthService`; Transport exclusive socket, promotion, AbortController, heartbeat and retry. None SID Press 06 to query the current account device and select the drop point; Do not apply token before selecting the target, do not create business runtime.

```mermaid
sequenceDiagram
    participant P as /remote/v4 pre-arrangement
    participant A as WebAuthService / same origin storage
    participant O as OAuth provider
    participant T as Terminal V2 transport
    participant R as Relay V2
    alt code + state (or error + state)
        P->>A: Reuse WebCallbackPage / handleCallback
        A->>A: Verify nonce; exchange token according to build environment and save login status
        A-->>P: replace safe app_return_to (including sid/mid/name/app_version)
    else enter normally
        P->>A: Read local JWT (verify cache and expiration time)
        alt no JWT
            P-->>O: Login page → authorize, app_return_to is the current complete URL
            O-->>P: endpoint origin /remote/v4 + original app_version/sid/mid/name + authorization parameters
        else no SID
            P-->>P: Press 06 to query the device → Recent online devices/device list
        else has SID
            P->>T: Create a unique transport
            T->>R: Bearer JWT + POST token {role: terminal}
            T->>R: ws2?token&mid → auth_init {device_sid, meta, client_ts seconds}
            R-->>T: auth_ack matched
            T-->>P: paired → existing bootstrap → workspace bridge → rpc-frame/ack
        end
    end
```

The mode of recall precedes the normal entrance; Production callback addresses are extrapolated by endpoint origin and local debugging is still allowed on the private net `return_to=/remote/v4` Forwards, only the construction that allows the development forwarding to be accepted in a visible way. `app_return_to` Co-source only allowed `/remote/v4` Reservations `/remote/__test__`(all with tail slashes) and shared paths already available; Remote query only release `app_version`,`sid`,`mid`,`name`, other arguments and fragment do not enter the OAuth safe jump. Test Entry Reuse `/remote/v4` Returns the original test link after a turnback, without adding a new OAuth or a private net callback path; I'll take it from here. [Test Entry Login Jumpback](./web-remote-login.md#login-jump-at-the-independent-test-entrance).

At the time of initiating the authorization, return_to also maintains the above-mentioned white list parameters to ensure that the gateway can select the resource by app_version before loading JS. The evidence is stored in the same source. localStorage Press nonce to save this login (including a full callback address) and exchange the matching logs with that address after you have returned. Specific borders and returns [Replay Save Scanning Parameters](./web-remote-login.md#The callback retains the scan code parameters) and [Back to other tabs in the same browser](./web-remote-login.md#back-to-other-tabs-in-the-same-browser).

Yes. SID Direct authentication, without first searching the list of devices; Press 06 after connection confirmed target failure[Old SID Automatically continue](#old-sid-automatically-continue) Query once. V1 hash/t Link Display invalid-mobile-connection, no calculation HMAC. Every time we reread it again, JWT, request and consume one-time term Transport uses shared V2 heartbeats (5 seconds ± 1 second/15 seconds watchdog), pair_status map and KICKED window. Mobile phone network 5x 500 ms x 2n with a maximum of 10 seconds, jitter ± 20%; First reconnection after the connection is established (disconnected, handshake timed out, heart beatless) ACK, DEVICE_OFFLINE No match. INTERNAL) Wait randomly in 0~1.5 seconds. See[We'll split up again.](#well-split-up-again); Open page and return to front desk without waiting. The desktop is kept at 1 second/maximum 30 seconds/jitter. First time KICKED Resumes after 2-5 seconds randomly, second termination in 60 seconds session-conflict You can't go back to the front desk and go around that end.

HTTP401 Or reconnect. JWT Missing: Close connection, clear local session, return login page, current complete URL returns the address as another login. 401 denied only when the request was filed. JWT: terminal token requests return 401 if the same source storage is another non-empty JWT(Other tabs have just re-entered) This time, 401 click retryable, next round to read new JWT (a) Reapply, not clear sessions; The device list requests to follow the same rule for 06. After auth_init AUTH_FAILED: device-not-owned; Toggle account numbers to clear sessions and keep return addresses. WRONG_PARAM: invalid-mobile-connection. DEVICE_OFFLINE Retain the 15-second broad limit for recovery; INTERNAL Maintenance of existing waiting/re-connection capability. Waiting is a legitimate match, keep your heart beating; Normal app data can only be received when certified; a bound raw frame of Bridge is shown in the following paragraph. dispose/Hanging up/rebuilding invalidates late token, old socket messages.

Mount a reliable frame to keep the connection: hidden/pagehide/freeze Then the transfer is followed and the backstage socket detects to reconnecting. In both of these periods, the same article was certified, monitored and still OPEN The socket may continue to receive the current Bridge `rpc-frame` / `rpc-frame-ack`.3.16.x used to throw them away with normal data and go back to the front desk with the next frame number off. physicalGap And Bridge's rebuilding. The rules are as follows:

- Transfer is awarded when the currently valid pair is recorded socket: matched; waiting, INTERNAL, close, replace and withdraw at the end. Lately arrived during hang-up is not re-granted and is re-confirmed by the original socket detection.
- When permission is valid, only the Raw frame is available pending/active adapter, verified by adapter bridgeSessionId, bridgeGeneration, recoveryId and the order and weight; Unaccepted frames are discarded and not returned to normal app payload. Normal app data (bootstream return, bridge-degraded I'm not sure I'm going to be able to do that.
- Only leave the connection out of station `rpc-frame-ack`. New `rpc-frame`, app requests, view statements and diagnoses continue to be suspended by the Paied Gate. ACK Do not change the transport status, do not trigger send-ready, Bootstream or check to repeat.
- Received during hang-up or detection INTERNAL(e.g. ACK Unable to find desktops at delivery) only withdraw permissions and keep socket and symmetry; Returning to the front desk to detect the original socket, failing to use the first pair for 30 seconds wait. There may be more than one current output at the same time ACK On the way, hub, back to each one of you. INTERNAL; Determines whether to hang or detect only the same paired socket window and not whether the licence has been revoked, repeat INTERNAL The results are the same.
- No change in duration: new departure stations in line backstage RPC(e.g., reading metadata after a change in mission status) is still subject to a 45-second raw period and recovery over time at the established downgrade; This rule does not undertake to retain the bridge at all times. The real offline, the socket off and the real serial number gap continue to recover.

```text
Desktop → same valid paired socket → mobile phone suspended / original socket detection
                              ├ rpc-frame / rpc-frame-ack → current bridge adapter (identity/sequence/deduplication) → ACK outbound
                              ├ Normal app data → discarded (unchanged)
                              └ waiting / INTERNAL → revoke permission, retain socket, return to the front desk for detection
```

Reconstruct the front and back stage to continue to detect the same socket first and reapply token if necessary; Verify desktop version in original order after rematching bootstrap/mobile-view-state, bridge, ACK Could not close temporary folder:%s snapshot/gap. Desktop `desktop-continuous` Cell phones. `web-remote-replayable` I'm sorry, sir. workspaceIdentity The order of recovery remains unchanged.

### Browser HTTP Uncompatibility

Terminal token and device list HTTP I'm not dependent on that. `AbortSignal.any()`,`AbortSignal.timeout()` or `throwIfAborted()`. In the absence of these methods, genuine requests and matching must still be completed and cannot be thrown and reconnected continuously in the construction of the requested parameters.

Two adapter shared request fields `AbortController`, connect the caller to the same request signal with the current 15-second period. Duration covers setch and full text reading; No early release is possible upon receipt of the response head. No request is made when the caller has been cancelled; Success. HTTP/Business errors, network failures, cancellations or time overruns are used to clear timers and caller listenings. Refuse early HTTP The state also terminates the unread text and avoids an open-ended request after the cancellation period. HTTP 401. Business errors and retryable network errors follow the original classification and do not swallow or return parts of the body.

```text
Before repair: token/list → missing static API → fetch not executed → reconnection/list failed
After repair: Cancellation signal of entrance/transport → AbortController within request → fetch + full text
                                               ├─ 15 seconds period
                                               └─ finally cleanup timer/listening
```

Helper only owns one. HTTP (a) The resources requested for cancellation; The navigation is held by Entry, socket/generation/Retry is held by transfer. The status of pairing protocols, account isolation, desktop consinouous and mobile phones remains unchanged.

Return: two static API I have no idea what I am doing here. token/list Success; Canceled the header and text phase of the request, cancelled the input zero request, and the text duration and successful/abnormal clean-up were tested adapter; The real loopback relay validates pairing and Bootstream fax. ML08 Pending Browser overwhelms the scan straight and uncoded device to send pairs to Bootstream, with three matrices API Missing x two-entry x cell phone/widescreen x deep and shallow themes, staggered in Chinese and English. This evidence is not a substitute for real machine browsers, production replays, or on-site user accident validation.

2026-10-19 Local validation: Compatible regression of 27 failed before repair, browser missing `any` Time token/WS/bootstrap They are both nil; Can not delete folder:%s: No such folder UT was eventually affected by 21 documents and 223 were adopted; ML08 24 Group Browser returns only once token, creates WS and pairs send Bootstream, evidence in `.tmp/remote-abort-api-compat-e2e/`. Normal conditions, lack of `any` Lack of `timeout` Real. HTTP/WS The probes were paired. typecheck, desktop E2E typecheck, Lint, Architecure and change file format checks are passed; lint alarm is in unmodified file. The real machine and the production environment have not yet been verified and the example is being used to maintain the pending.

### Cell phone paperwork and intercepts.

The table below retains the 05 stage text; 06 Replaced with Device List SID Scanning is slotted and enabled to " Select Other Devices". The current list of devices and the attribution failed action is 06; Failed page subactions use Button ghost below the main button.

| Page/Element                       | zh-CN                                                                                                       | en-US                                                                       |
| ---------------------------------- | ----------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------- |
| Login Title                        | Continue to use Web remote control after login                                                              | Sign In To Continue                                                         |
| Login Description                  | Select the same login platform as the computer and use the same account number.                             | Choose the same sign-in provider and account as on your computer.           |
| Z. AI Login button                 | Connection PixCode Continued use (global)                                                                   | Connect to PixCode (Global)                                                 |
| account processer login button     | Connect to account program (China)                                                                          | Connect to account provider (CN)                                            |
| No sid title                       | Please scan the desktop 2D code.                                                                            | Scan the desktop QR code                                                    |
| No sid description                 | Opens Web remote control at the computer end, then scans the 2-dimensional connection with a mobile phone.  | Open Web remote control on your computer, then scan its QR code to connect. |
| Attribution Failed Title           | The device is not a current account                                                                         | This device does not belong to this account                                 |
| Description of attribution failure | Please log in with the same account number as the computer.                                                 | Sign in with the same account as the computer.                              |
| To the failed master button        | Reconnect                                                                                                   | Try Again                                                                   |
| Sub-buttons for Failure            | Toggle Account Number                                                                                       | Switch account                                                              |
| Preserve device actions (hidden)   | Select Other Devices                                                                                        | Choose another device                                                       |
| Parameter Failed Title             | Cellular connection disabled.                                                                               | Mobile Connection Invalid                                                   |
| Parameter Failed Statement         | The 2-D code parameter of the current page is invalid. Please scan the latest 2-D code for the desktop end. | The QR parameters are invalid. Scan the latest desktop QR code.             |
| Parameter failed button            | Reconnect                                                                                                   | Try Again                                                                   |

Cut-off matrix: Login door restricted / none SID / device-not-owned × 390px / 1024px × PixCode Light / PixCode Dark × zh-CN / en-US 24 copies; Phening Example `packages/web/test/e2e/remote-control/authentication/manual-review/pending/remote-login-v2.mjs`, do not automatically correct. Test the seams to follow the defined preset of the promissory note + injection auth/fetch/location/storage/transport And real loopback fake play.

| Example | Conduct and assertion                                                                                                                                                                               | Automation level                               |
| ------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------- |
| ML01    | None JWT Show double platform login door, zero token/WS; Eight out of 24 matrices.                                                                                                                  | Pending Browser                                |
| ML02    | Login None SID Query the device and show the list, select the first zero token/WS;06 Update to Mixed/Free List 16                                                                                   | Pending Browser                                |
| ML03    | AUTH_FAILED (a) Demonstrating the failure of attribution; Toggle account clearing sessions and keep them URL; Eight.                                                                                | Pending Browser                                |
| ML04    | Two platforms x mobile phones/widescreens to maintain back-to-back sweep parameters, and save nonce/provider/Call back, change token by original address and jump back, pair up and send Bootstream | Pending Browser, controlled OAuth/relay        |
| ML05    | Login Direct term token/auth_init/Match Send Bootstream                                                                                                                                             | Pending Browser                                |
| ML06    | Token401 Re-entry and Retention of Document URL, No WS                                                                                                                                              | Pending Browser                                |
| ML08    | Missing AbortSignal static API , the scan straight and the device list selection is completed token/WS/auth/Match and send Bootstream                                                               | Pending Browser, `remote-abort-api-compat.mjs` |
| ML09    | Old JWT token requests to write new tabs while travelling JWT Late, 401. Not clear. Use new. JWT Reapply and match                                                                                  | Pending Browser                                |

### Environmental acceptance and inspection records

Root version maintained `3.13.0`. OSS Test current line overlay `3.13.0/` (b) A colleague who would like to know that he still uses the V1 desktop; The real machine "Scanning for the first time logs back and back" and "Down and Straight Company" need to be recorded separately. Automation of local evidence is not the same as reality. OSS Gateways, real machines and cross-relay acceptances.

2026-09-19 Local automation: ML01–ML06 A total of 27 checks were passed, and 24 matrix screenshots and results were obtained `.tmp/remote-login-v2-e2e/`(`index.html`,`matrix.jpg`,`results.json`); Eight screenshots were updated after adjusting the contrast between the new scrutinizing card angles and the attribution failure logo. RV01–RV03 Six groups of browsers are configured through; home-only The absence of a call for subscriptions to events with a dynamic session/working area still exists and does not claim to cover the operation of the mission. 296 items of Web31 document and 48 items of equipment/cell phone transfer orientation; typecheck/lint/architecturePass.

Full single measure still received feedback. E2E `/private/tmp` The path is asserted to be blocked and the source document is aligned with the start of the mission; Checking the checkbook for fixture location.href Missing repaired and passed the entire web collection. Not yet. OSS Overwrite with real cell phone OAuth evidence, unmarked test environment acceptance complete, not automatically locally submitted. Standards/Spec The issues of waiting timers, late arrival events and scrutinizing card round corners identified by the two-axis review were repaired and directed review passed.

## List of mobile devices and recent devices (06)

This section corresponds to [06 issue](../issues/web-remote-control-relay-v2/06-mobile-device-list-and-last-device.md) 2026-09-19 Users have confirmed lines, files and behavioral programs. This section replaces none of 05 SID (b) Scanning and hidden "Select Other Devices" actions; 05. SID The direct company, OAuth, and the Business Recovery Compact continue to apply.

### Droppoint, status attribution and refreshing

`WebRemoteControlEntry` is the only owner of the entry view, device list request and automatic connection to admission; Pages only project and send selection, refresh and switch account numbers. The evidence continues. `WebAuthService` Hold, device online fact from the current account `GET /api/v1/remote/device`, localStorage Recent SID/MID (a) Just preferment, not to prove belonging or online; Co-source localStorage The name of the device and the platform are also remembered as displaying preferences and not participating in identity, belonging or online judgement.

1. Reaction mode and login door ban to maintain priority; Yes. SID Continues the 05 direct connection, without querying the device list. Once the direct link has confirmed the target's failure, press the following:[Old SID Automatically continue](#old-sid-automatically-continue) Query once.
2. Logged in and none SID , read the same source localStorage It's... `pixcode-web-remote-last-device-sid` and `pixcode-web-remote-last-device-mid`, remove the list of devices with the current account number and determine the drop point in the following order:
   - Return list contains the latest SID and `online=true`: Automatically connect to the SID.
   - Recent SID Not online (offline or deleted from desktop) but recently MID Only 1 online in the current list SID: Automatically connect this SID. After re-registration of the same computer, SID It's gonna change. MID On behalf of the same machine, the list has been limited to the current account number and is therefore directly accessible. Recent MID Missing (recorded only) SID , take the most recent in the list SID Records MID.
   - The same MID There's a lot of online stuff. SID, no record, or none of the above: display lists, not all other computers or connections.
3. The recent automatic device connection is only tried once when this uncoded entry is successfully accessed for the first time. When you enter a list, you refresh the list manually and back to the front desk and only update the list, without suddenly jumping into the connection. The failure page actively "Select Other Devices" always skips the recent automatic connection of the device and avoids returning to the newly failed device.
4. Ask once when the list enters, click to refresh the request once, `visibilitychange` Turn into `visible` (a) Once requested; Hide without request, without question. The refresh button in the request is disabled and the overlap triggers the consolidation to the current request; Cancels the request and invalidates the old result when you leave the list, switch account numbers or start connection.
5. (b) The first display of a case for loading; Keeps the current list while refreshing but temporarily disables the selection. When the request fails, displays errors in the list and refreshs the entry, does not pretend to be an empty list, or keeps old data if they exist and cannot be connected until the refreshing is successful. HTTP 401 Clear Session Back Login, Keep Current Return URL; Networks, 5xx, non-successful business codes or illegal responses all indicate failure to load and do not initiate the inquiry.
6. localStorage Reading failure is processed with no recent record and writing failure does not block connection. The current account list has to be reset after account change to verify the latest SID/MID, the result of an old list or an old request is not used.

```mermaid
sequenceDiagram
    participant P as entrance arrangement (list and admission owner)
    participant S as origin localStorage (nearest SID/MID preference)
    participant R as Relay V2 (device and online facts)
    participant T as existing terminal transport
    P->>S: No SID entry reads the latest SID/MID
    P->>R: current JWT + GET device
    R-->>P: Current account device list
    alt Most recent SID online
        P->>P: replaceState writes sid/mid/name and retains app_version
        P->>S: write latest SID/MID
        P->>T: Reuse 05 connection path
    else the most recent SID is not online, but the most recent MID is exactly 1 online SID
        P->>P: replaceState with this online SID
        P->>S: write latest SID/MID
        P->>T: Reuse 05 connection path
    else no record, MID multiple online SID or completely offline
        P-->>P: Display the sorted list
        P->>R: Manual refresh/return to the front desk → GET device (no polling)
        R-->>P: Only update the list while this entry is still valid
        P->>P: Select online device → replaceState
        P->>S: write latest SID/MID
        P->>T: Reuse 05 connection path
    end
```

Undo list to refresh listening when you enter a connection. It's still there after the match. bootstrap/bridge (a) Take over; Desktop `desktop-continuous` Cell phones. `web-remote-replayable` # The city #workspaceIdentity, ACK, snapshot/gap The order remains unchanged.

### List Layout and Text Line Frames

2026-09-23 Alteration (protocol confirmation archived on `prototype/mobile-remote-redesign` Branch: Independent full screen page, using original App Group List style, no longer using center card. Page horizontal 16px white, with a security zone at the top; The wide screen (768px) is also in the middle column, with the maximum width `max-w-md` No, no, no, no, no. Group Containers As `rounded-xl`, the icon block of the platform inside the container is: `rounded-lg`; Lines can click at not less than 64px. The entrance provides a rolling container at the height of the visual mouth, which is rolled vertically when the content is above the height to ensure the end of the equipment. Default theme `pixcode-dark`, following existing saved themes; Do not add a theme or language to switch controls.

```text
┌──────────────────────────────────────┐
│ [Z] PixCode                            │
│Select computer (⟳) │
│ (J) jyrong · PixCode Switch │
│                                      │
│ Online 2 │
│ ┌──────────────────────────────────┐ │
│ │ [] Alice’s MacBook Pro         › │ │
│ │ ●  macOS · PixCode 3.15.0          │ │
│ ├──────────────────────────────────┤ │
│ │ [⊞] Workstation 2 connections › │ │
│ │ ●   Windows                      │ │
│ └──────────────────────────────────┘ │
│ Offline 2 │
│ ┌──────────────────────────────────┐ │
│ │ [L] Home PC                       │ │
│ │ Linux · Offline │ │
│ ├──────────────────────────────────┤ │
│ │ [▭] Unnamed device │ │
│ │ Offline │ │
│ └──────────────────────────────────┘ │
│ Don’t see your computer? Log in to PixCode on the computer │
│ Use the same account and enable remote control, then refresh.   │
└──────────────────────────────────────┘

"Home PC" is a device that this phone has seen online before and is now offline. The name and platform come from locally remembered records; "Unnamed device" is an offline record that has never been online on this phone and displays a general computer icon.

Empty list: retain the page header, title, account line and refresh icon; replace the list area with a centered computer icon,
"No device yet", description "Log in to the same account on the computer and enable Web remote control, then refresh the list."
and a "Refresh" button with text.
```

- Apply logo icons to the left of the header for the desktop title bar `logo-zai.svg` 20px, with background colours, sharing deep and shallow themes) plus "PixCode" text, pure static identification, non-clickable; icon is a decorative picture, and readable names are assumed by text. in the line box `[Z]` is the icon.
- The right side of the title " Selecting the computer" is a refreshing icon button (clicking area 40px with readable name " Refreshing ", requesting a circle and disableing); Do not do the drop-down update to avoid conflicts with the movement browser and the inner browser's own lower-train gestures.
- The next line in the heading is the current account number: the header (or the header)`avatarUrl`, when missing, the name, the name, the name, the "-" and the login platform (or the name of the name). `PixCode` / `account provider`) Right Text Button Toggle Open[Manually switch account numbers to confirm bullet windows](./web-remote-login.md#manually-switch-account-confirmation). The account number information is read only from the login information kept on this machine, without verification or clean-up; If read is not available, only the text button " Toggle account numbers " is shown in the row.
- Full registration of the current account `device_mid` , same as MID Always showing only one; SID It's still the separation key that connects to local business, not merges. SID , do not delete or rewrite the service record.
- Device items are divided into "online {n}" and "offline {n}" groups, which are entitled to a weaker small word plus quantity; Groupings without members do not appear as a whole. The offline group is weakened as a whole, does not fold, does not provide for deletion.
- The name of each record to remove the initial blanks `meta.name`, the name of the device to be remembered locally (see the following section) is still missing. Online records are front, not empty, sorted in the current language by the displayed name and complete by the same name/empty name MID, SID Set a stable sequence. The entry is organized in this order: the equipment is given the name of the display recorded in the header; Any SID Online is placed in an online group, showing only one item on the offline. (a) Successfully refreshing the projection of online facts and connections from the current response without slowing down the historical connection; Only the device name and platform allow a return to a record that is locally remembered.
- The left side of the device line is the 36px platform icon block: `meta.platform` Yes. `darwin` / `win32` / `linux` Show time separately macOS / Windows / Linux brand icon (Simple Icons, / /Simple Icons)CC0) is unknown or missing to display a generic computer icon; The online device folds successful dots at the bottom right corner of the icon. First behavior device name (single line cut, empty name "unnamed device"), secondary behavior description: online single connection is "{platform}. PixCode {version}, multiple connections online are "{platform}", offline is "{platform} offline", and platform segments are omitted when the platform is unknown.
- The device ID default is not shown; Add item at the end of the row of the item only if the item of the same name appears in the same group `device_mid` The first 8 places ("id a12b34c5)" are used to distinguish, while the first 8 places are not involved in identity determination. I'm fine. MID Snippets are fake names.
- There's only one online. SID , the whole line of the line is a focusable button that supports touch, touch, touch. Enter/Space, click to connect to the SID, the right display goes into the arrow. All offline lines are disabled, weakened and without arrows. The state is not only colour-based: the offline line is followed by text " offline " and the online line is entered with arrows.
- Multiple SID There is still only one device item on the online line, showing the "{n} connection" on the right side of the line and entering the arrow; Click to pop up the selection layer from the bottom (see Multi-Contuit Selection), and the user clearly chooses to connect without speculating on the time of registration or discarding the connection target.
- At the end of the list is a weak note: "Don't you see your computer? on computer PixCode Log in to the same account number and open remote control, and then refresh.".
- Title used `text-ui-xl font-semibold`, device name used `text-ui-base font-medium`, sub-lines, group headings and description used `text-ui-sm`; Colours use existing semantics token.

### Multi-connection Selection

The bottom shell is named after the device and says, "There's one on this computer." PixCode Online, select the one to connect". One line for each online connection: Left Platform Icon, first row "PixCode {version} (in missing version)PixCode 2), second line'{relative time} Start. id {SID End 6 bit}, where startup time takes the SID It's... `created_at`; Right into the arrow. The bottom is the full width Cancel button. We're gonna need a shell casing. DESIGN It's... `bg-popover`,`border-popover-border` and `rounded-t-2xl`; Following the focus of the dialogue box with Esc close semantics, select after closing the layer and walking with the same single connection; Connecting lines within the shell layer are also disabled when refreshing or refreshing failed. Full SID Do not display on interface, write still URL With recent records.

### Device name and platform to remember locally

The service only passes when the device is online `auth_init.meta` Carry host name and platform, offline log `meta` It's empty. In order to keep offline devices identifiable, the mobile phone hosts the online device name and platform that it has seen, in the same range as the cell phone. localStorage, does not synchronize to the service or other mobile phone.

- Storage Keys `pixcode-web-remote-device-names` value JSON Array `[[device_mid, name, platform?], …]`, in order of most recent updates, up to 50 articles; The longest unupdated entries are phased out when exceeded. Key is complete `device_mid` The same computer is registered for new purposes SID The same record is shared. Read compatibility only `[device_mid, name]` Two old entries (platform considered unknown).
- Writing Time: Once the list of devices is refreshed successfully and the account number checked, press the item of device that has an online connection to the current response and displays a name or platform that is not empty MID Write and move to the nearest position; The computer will cover the old name the next time it changes its name. Selecting the device, matching success and swipe straight companies does not add to the writing.
- Time to read: Read the cache first in the same refreshing and then use it to complete the display name and platform of the offline record. Shows the priority of the name as the current response `meta.name`, locally remembered names, empty names (showing "unnamed devices"); The platform is the same. The platform icon that connects the process page is also connected to the current MID Reads the record and displays a generic computer icon when you cannot.
- Reading failed, content is not legal JSON or the entry is not in the right shape, press any record-keeping; Writing failed silently ignored. Neither of them prevents the display or connection of the list.
- Toggle account number does not clear the cache: the record belongs to the machine, not the account number, and the list of another account does not appear in it MID, the cache entry will not be displayed.
- Cache does not participate in the recent automatic device connection, attribution or SID Segregation; Yes. SID The scan entry does not read it to determine the connection target.

```text
GET device record successful → Account verification passed → Read local device name/platform cache
                → Use cache to complete offline record display name and platform → Aggregate and sort by MID
                → Write device items with online connections and names or platforms back to the cache (LRU, ≤50)
                → Page display projection
```

The device aggregates the owner and the event order:

```text
Current account GET device record → WebRemoteControlEntry Verify account/request validity
                     → Derive device items by full MID (preserve all online SIDs)
                     → The page displays a device item → The user selects the online SID within the item
                     → Entry re-verifies the current list/account → Original SID connection path
```

The most recent device is automatically connected in the order of the drop-point section: the most recent SID Online priority; Or just be the closest. MID Just as it was. One online. SID , and replace it with the SID multiple online SID is still selected by the user. Yes. SID The sweep entrance is not affected by aggregation. After refreshing, refreshing failed or account changes, all connection buttons follow the old admission and the late result does not provide a basis for a new connection. Desktops continuous, mobile, replayable, workspaceIdentity and press SID The business status of the saved remains unchanged.

### Connect Process Pages

Replace the connecting process page between the selected device (or automatically connected) on the first page of the task with the full screen: keep the top left corner PixCode Brand, with 64px platform icon block in the middle of the page, " Connecting {equipment name}" (" Connecting computer without name"), the current stage file with the circle, and 4 progress bars (connection transit service Designation equipment rights waiting for desktop end pairing Synthetic workspace). Re-profiling only, the source of the phase remains the state of the phase, without changing the logic of the phase or restoring semantics; Non-linear stages, such as reconnection, backstage waiting, are not highlighted, and the original description is added to the current text.

### Bilingual cases

| Page/Element                 | zh-CN                                                                                                                          | en-US                                                                                                          |
| ---------------------------- | ------------------------------------------------------------------------------------------------------------------------------ | -------------------------------------------------------------------------------------------------------------- |
| Brand                        | PixCode                                                                                                                        | PixCode                                                                                                        |
| Title                        | Select Computer                                                                                                                | Choose a computer                                                                                              |
| Refresh Button Name          | Refresh                                                                                                                        | Refresh                                                                                                        |
| Account Operation            | Switch                                                                                                                         | Switch                                                                                                         |
| Account Buffering Actions    | Toggle Account Number                                                                                                          | Switch account                                                                                                 |
| Online Grouping              | Online                                                                                                                         | Online                                                                                                         |
| Offline Grouping             | Offline                                                                                                                        | Offline                                                                                                        |
| First Load                   | Loading device...                                                                                                              | Loading devices…                                                                                               |
| Offline Description          | Offline                                                                                                                        | Offline                                                                                                        |
| No name                      | Unnamed Device                                                                                                                 | Unnamed device                                                                                                 |
| Multiconnection              | {n} Connections                                                                                                                | {n} connections                                                                                                |
| Multiconnection Description  | There's one on this computer. PixCode Online, select the one to connect.                                                       | {n} PixCode instances are online on this computer. Choose one.                                                 |
| Connection startup time      | Start {relative time}                                                                                                          | started {relative time}                                                                                        |
| Cancel                       | Cancel                                                                                                                         | Cancel                                                                                                         |
| No hint found                | Didn't you see your computer? on computer PixCode Log in to the same account number and open remote control, and then refresh. | Don't see your computer? Sign in to PixCode on it with the same account, turn on remote control, then refresh. |
| Empty title                  | Equipment not available                                                                                                        | No devices yet                                                                                                 |
| Empty state statement        | Login the same account at the computer end and open Web remote control, and then refresh the list.                             | Sign in with the same account on your computer, enable Web remote control, then refresh this list.             |
| Loading failed               | Could not load the device, please check the network and refresh it.                                                            | Could not load devices. Check your connection and refresh.                                                     |
| Connect Process Title        | Connecting {Employername} / Connecting computer                                                                                | Connecting to {device} / Connecting to your computer                                                           |
| Failed Page Selection Device | Select Other Devices                                                                                                           | Choose another device                                                                                          |

### URL, Recent Devices and Failed Page Actions

Manual selection to share an automatic connection with the most recent device SID Corresponding `device_sid`,`device_mid`,`meta.name`♪ With ♪ `history.replaceState` Overwrite `sid`,`mid`,`name` And keep the original. `app_version`; Remove old when no name `name` Do not write to Unnamed Devices URL. And then write to the latest SID and MID, and then call the existing connection path. Storage failure does not block the connection; The same click cannot be accepted again. Page Refreshs by 05 SID Path restored.

Yes. SID The scan/historical link was updated after the replay match was successful SID(URL The tape. `mid` Updates the latest at once. MID(iii) "Recently used" to include scans; The direct chain of attribution failed to cover the most recent records. Pressed SID Saved clit ID, workspace selection and mobile-view-state Both the original key and the isolation are maintained.

Failed page "Select Other Devices" Clear URL It's... `sid`,`mid`,`name`(and the legacy of the illegal old link) `hash`,`t`), Reservations `app_version`, release the current connection to the business resource and then enter a list process that clearly skips the automatic connection. It doesn't clear the button. SID Saves the business status. `device-not-owned` Show two actions: Toggle Account Number as Main Button, shared with List Page[Manually switch account numbers to confirm bullet windows](./web-remote-login.md#manually-switch-account-confirmation), maintain the current target after logout URL Back login; Select Other Devices to be the bottom ghost button and leave the current account selection device. The remaining connection failed to retain the existing primary test button and add the selected device secondary action.

### Old SID Automatically continue

Desktop received at auth_init AUTH_FAILED We'll re-register, and we'll get new remotes when we change the account numbers. SID; Same computer. MID No change. Old sweep links, historical tabs, or paired pages are still old SID, the user will manually "select other devices" or recode. 2026-10-27 User confirmation changed to automatic continuation, and the rules are reproduced in this section. ] SID No new devices are found or asked:

1. Trigger: Any connection (Yes) SID Direct connection, list selection, recent device automatically connect) to `device-not-owned`(auth_init AUTH_FAILED(b) or `desktop-disconnected` First time waiting time out, DEVICE_OFFLINE The time limit for the extension to return to the front desk has failed. `session-conflict`,`relay-unavailable`,`invalid-mobile-connection`,`auth-required` Other failures remain the same.
2. Query: Bootstream is using the current connection after it has been released JWT Request one time. `GET device`; Keeps the current image during the query, without flashing out the list page.
3. Location: connected with failure SID For the most recent SID Other MID(URL `mid`, take the list when it is missing SID Records MID) For Recent MID, value according to the Droppoint rule. Only the result is another one online. SID \_Other Organiser replaceState Write `sid`/`mid`/`name` I'll write the latest. SID/MID, go 05 build a company)Original SID Still on line, same MID 0 or more online SIDNone MID , displays the original failure page and its existing actions, and chooses the computer.
4. (a) The boundary: the new links that follow up have failed before the pair has succeeded, no longer continues, and the page of failure is displayed directly; If the match fails again, it may be renewed again in accordance with the same rule. There is no timer and retry loop.
5. Query failed: 401 matches the device list request (JWT Changed to re-entry by new login and return to login without change; Network, 5x, illegal response displays the original failure page.
6. State of operations: new SID Go new Bootstream, press SID Isolated cent ID, workspace selection and mobile-view-state Do not move, don't use old Bridge, RPC or remoteSessionId.

```text
Connection SID_old ─► transport final state: device-not-owned | desktop-disconnected
   bootstrap releases the connection ─► Entry.onFailure
   Entry: This connection has been paired, or is it not a connected connection?
     ├─ No ─────────────────────────────────────────► Original failed page
     └─ Yes ─► GET device (current JWT, once)
               ├─ SID_old online / same as MID 0 or ≥2 online / no MID ─► Original failure page
               └─ Same as MID only online SID_new ≠ SID_old
                    ─► replaceState(sid=SID_new) ─► Write the latest device ─► Connect SID_new (cannot be connected before pairing)
```

2026-10-27 Local Validation (late 401 and old SID It's an automatic follow-up. macOS arm64):

- `remote-login-v2.mjs` 82 adopted in full, including ML09 and MD11–MD13; All of these failed on Entry before the change (direct logout, no follow-up or no query). MD04 The number of list requests with the attribute failure matrix is updated to a number of successive queries in this section.
- `remote-device-groups.mjs` 24 Group, `remote-abort-api-compat.mjs` 24 Adopted. `remote-device-switch.mjs` Both before and after the modifications were stopped at the same place (session moving bullet window mask, not waiting) `onboarding-page`) is not consistent with existing UIs and does not claim coverage on this basis.
- Real Entry Runtime scene: re-engineered and failed, failed before pairing, list 401 and network failed, during query JWT Change, URL None MID,`session-conflict` Wait and no query.
- Desktop: Real manager + loopback fake play over token and registration late 401 (before fix) `auth-required` New after repair. JWT I don't know. JWT Unchanged 401 still `auth-required`, ordinary grid disconnection; AUTH-08 Two Electrons with four examples.
- Controlled playback and interfaces do not equal real, online or Windows/Linux Receiving and Inspection.

### Device portal for connected pages

The wide screen remote control column shares the project sidebar with the first page of the cell phone task, showing the "Current Device: {name}" and text button "toggle devices" under the sidebar navigation (English) `Current device: {name}` / `Switch device`). Name with this connection parameter `deviceName`, remove the lead blanks; Show 'unnamed devices '/ when missing `Unnamed device`. Cellular chat pages continue to return to the entry point of the first page of the task.

`WebRemoteControlWorkspaceSwitcherApi` Add Optional `deviceNavigation`, by Web Bootstream into the display name, platform and selection device command; It's UI navigation capability, not through workspace bridge/RPC Pass. Normal desktop, normal Web, or caller that does not inject that capability does not show the device entry. Normal Bridge and First Page only (home-only Both connections are injected into the same capacity.

Reuse after clicking `WebRemoteControlEntry.chooseOtherDevice()`, does not refresh the entire page, does not re-entry, does not add a list of devices or connect status owner. Its abort first releases the current Bootstream transport, requester, Bridge registration, version validation and life-cycle listening, and then displays the list; The old walk result is not to remount the original device. Retain existing URL Cleaning and SID (b) The segregation rule, which clearly skips the recent automatic connection of the device; Users select the online device before launching the new connection.

```text
Before repair: Connected to the home page → only workspace/task navigation, unable to actively enter the device list
After repair: Header button → Entry.chooseOtherDevice → abort current bootstrap
                 → clean connection/bridge → no auto-connected device list → select device → new bootstrap
Business boundary: desktop continuous / mobile replayable → original task owner (all unchanged)
```

Acceptance and acceptance: add a new example for pending browser `packages/web/test/e2e/remote-control/projects/manual-review/pending/remote-device-switch.mjs` Covers the entry after the scan is connected, keeps the list while the latest device is still on line, selects another device and writes back URL/Name, old connection release and late response, refresh SID Recovery; Mobile phones/blank screens, deep themes, Chinese/English checking entry layouts and long device names. The components return to the lack of coverage and the absence of an equipment name, and re-use the re-entry/recent existing tests of the equipment. Controlled relay/Desktop response does not equal the real cell phone Outlook and online deployment validation.

2026-09-19 Local validation: Web and related UIs have 39 single files of 417 approved; `pnpm exec tsx packages/web/test/e2e/remote-control/projects/manual-review/pending/remote-device-switch.mjs` The 12-group configuration passed (cell phone) bridge/home-only, widescreen Bridge x Deep Subject x Chinese English) and check old write-off, new SID Register and refresh. The screenshot and the item-by-line results are in `.tmp/remote-device-switch-e2e/`. typecheck, Lint (61 already warning / 0 error, architecure and desktop) E2E typecheck passed.

Validation limit: wide screen home-only It's still there. `onDynamicWorkspaceEvent` / `onDynamicLocalTtftFacts` The subscription gap was blocked and not included in the adoption matrix; Cell phone. home-only Maintained and recorded `onDynamicSessionsIndexFrame` Unusual. `createHomeOnlyWebRemoteControlServices` Before repair HEAD In full agreement, the contract for its services has not been extended this time. Widescreen home-only (a) Failure to complete acceptance and inspection; The real phone, the Oouth and the online deployment are still unverified.

2026-10-11 Update: home-only Open service to press RPC The event name contract returns empty Event, home-only `Root` Mount to mark ready. (Pymmetric dithering does not reset the head page). `remote-device-switch.mjs` Remove the known exception and expand it to 16-group configurations (cell phone/widescreen x) bridge/home-only x Deep Subject x Central English) All adopted, page is not abnormal. The same day home-only First page to be displayed in the sidebar of the item `listWorkspaces` List of workspaces and reconnected entrances (see[Virtual project § 6.0.3](../superpowers/specs/2026-09-09-virtual-project-design.md#virtual-project-design-planning)), Pending Example `remote-home-only-workspaces.mjs` Group 8 configuration (cell phone/blank screen x deep theme x Chinese English) is passed, overriding the reconnect failure hint, reconnecting successfully and then turning to openable, clicking to build Bridge. The real phone, the Oouth and the online deployment are still unverified.

### Receiving and inspection plans and records

2026-09-23 Reversion of device pages (grouping list, account line, platform icon, multiple connection bottom layer, same MID Auto-relay, full screen connection process page: single-covered device name/platform cache old and new, most recent SID/MID Droppoint (online) SID Priority, same MID Only Online SID Continuation, multiple online or full offline display lists, account only, grouping/rename ID/Multi-line and connecting process stages. Pending browser example updated with new layout: `remote-login-v2.mjs` 75, `remote-device-groups.mjs` 24 Group (Multi-connected Layer Keyboard Selection and Screenshot), `remote-device-switch.mjs` 12 Adopted by the Group; The connecting process page is manually checked by a screenshot in English of 390/1024 x Deep Theme x. Controlled interfaces are not equivalent to actual mobile phones, or OAuth or online deployment acceptances.

2026-09-22 Compositation of equipment MD08–MD10: single-entry coverage MID 1 online + 11 offline, full offline, multiple online SID Top 8 bits same but complete MID Different, recent SID Still matching, refreshing and replicating. SID Selection, account segregation and change in response order are prohibited. Phening Browser Example `packages/web/test/e2e/remote-control/projects/manual-review/pending/remote-device-groups.mjs` Overwrite single device display, multi-connect keyboard selection and URL Accurate writeback, refresh disabled/failed/recovered; 390px/1024px x Deep Subject x Medium English check layout and long ID. Reuse existing login and switch device browser returns and does not automatically correct; Controlled interfaces are not equivalent to real mobile phones or online deployment acceptances.

Local validation: 4 new aggregate returns failed before repair; After repair `pnpm exec vitest run packages/web/test/webRemoteControlEntry.test.ts packages/web/test/webRemoteControlDeviceListPage.test.ts packages/web/test/webRemoteControlDeviceClient.test.ts` A total of 35 were adopted. The 12 records captured at the site were returned to the real Entry site for one item of equipment and one online connection. `node packages/web/test/e2e/remote-control/projects/manual-review/pending/remote-device-groups.mjs` The 24th group passed. The screenshot and the results are in. `.tmp/remote-device-groups-e2e/`; Same directory. `remote-login-v2.mjs` 59 were adopted, `pnpm exec tsx packages/web/test/e2e/remote-control/projects/manual-review/pending/remote-device-switch.mjs` The 12 groups were adopted. Add a new example to amend the "Employance of error hints before refreshing completion" test waiting sequence; This is still recorded in the case where the first run of the switch was interrupted by career guidance and debugged runback. home-only Subscription to alarms, without modifying the behaviour of guides or empty services. typecheck, desktop E2E typecheck, Lint (60 with warning / 0 error), atchitecure, change code format check passed; At that time, the structure gate had not yet covered the Web module, and the owner boundary had been re-checked by the above configuration; The current coverage is described below as "modular boundary and structure acceptance". No online registration, no deployment, no implementation of real mobile/OAuth acceptance.

Test the seams to follow the parent issue specified pre-format open interface (injection of the auth, false device interface, location/history/storage ) and the list page rendering, which does not test for private writing. Coverage of recent online/offline/non-existent, cross-account list, sorting and same name, three refreshing triggers, no question of rotation, not automatically skipping to refresh, late response discard, 401 network failure, URL With recent SID Writes, stores unusable, empty lists and fails pages. Equipment HTTP The adaptor reuses the shared V2 parser to authenticate the current account isolation and envelope error by false relay.

Continue `packages/web/test/e2e/remote-control/authentication/manual-review/pending/remote-login-v2.mjs`, add mixed online/offline and empty lists x 390 px/1024px × PixCode Light/PixCode Dark × zh-CN/en-US 16 screenshots; Will ML02 Scanning is updated to the device list entry, maintaining login and attribution failure. Interactive verification over manual refreshing, back to front desk refreshing, after selecting the device URL, refreshing straight-links and changing equipment from failure pages.

Real machine acceptance is performed and recorded in the test environment: uncoded selection device connection, refreshing and recovery, another account access SID The link fails to attribute, switching to account number after the link is connected. Achieved, and the results of the automated and cross-checking are recorded below; Still no real cell phone, OAuth provider and OSS Test the acceptance evidence for the gateway.

2026-09-19,06 Local realization of acceptance and inspection records:

| Authentication                                              | Results and evidence                                                                                                                                                                                                                                                                                                                                                                                                                                                                |
| ----------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Pre-arrangement, device interface, component and web return | (b) The adoption of the three-hundred-and-thirty-second part of the web 33; Covers recent equipment diversions, current account list validation, three refreshing/mergers and no-rotation queries, late response cancellations, unserviceable storage, URL Rewrite, Failed Page Actions                                                                                                                                                                                             |
| ML01–ML06 / MD01–MD06 Browser                               | 41 passes: 32 entry charts (out of which 16 are lists of equipment) and equipment selection/renewal/recent equipment diversion/failure to switch equipment/account cut/deep screen roller and keyboard selection/entry jump path                                                                                                                                                                                                                                                    |
| Screenshot                                                  | `.tmp/remote-login-v2-e2e/index.html` is the complete index; `device-matrix.html` / `device-matrix.png` 16 overviews for the equipment list, with 390 px and 1024 px full viewings retained for the original map; `results.json` Save result-by- result                                                                                                                                                                                                                             |
| Restore Existing Version RV01–RV03                          | 6 sets of configurations are adopted; Yes, I do. home-only Active session/working area incident subscription alarms still exist, not claiming to cover task operations                                                                                                                                                                                                                                                                                                              |
| Code and Build                                              | `pnpm typecheck`,`pnpm lint`(60 warning / 0 error),`pnpm architecture:check --changed`,`pnpm --filter @pixcode/desktop typecheck:e2e`, the then v4 single directory was built (the command was deleted at 07 and is now in use) OSS Versions of directory construction; At that time, the Web module was not included in the manual analysis; For the current scope see "Moldular boundary and structure acceptance", which is checked without substitution owner/Time series check |
| Two-axis Review                                             | Standards and Spec are closed for reported problems; Adding an entry scroll layer to a global ban on scrolling root packagings, providing focused feedback to keyboards, and supplementing offline background/rounding; Web portal adds its own Tailwind scan, production CSS The status class exists and is effective with browser computing styles                                                                                                                                |
| Full single measure                                         | 1921 documents/18002 were adopted, 3 documents/3 failed, 2 documents/12 jumped, and 1 Vitest Teardown abnormal; See the border below for more details, without declaring full passage.                                                                                                                                                                                                                                                                                              |
| Test the environment real.                                  | Not implemented: True mobile phone uncoded devices still need to be connected, refreshed and restored, cross-account attribution failed and account switching changed; Locally controlled OAuth/relay No substitute for this item                                                                                                                                                                                                                                                   |

I'm not sure if I'm going to be able to do that. `packages/desktop/test/e2eRuntimePaths.test.ts` Noted already `feedback/manual-review/pending/feedback-upload-privacy.test.ts` Using the temporary path of the nudity system, the orientation rerun still failed and the promissory note did not modify the document. `packages/provider-node/test/pixcode-builtin-process.test.ts` Full-scale waiting subprocesses timeout, `packages/desktop/test/webRemoteControlTransport.test.ts` It's... KICKED The restoration of time series claims failed, with separate direct runbacks (1 item 11); `packages/services/test/conversationShareComposition.test.ts` Report Viteest workingr teardown anomaly, directed 2 passes. These orientations cannot replace full-scale success. This note is kept unchanged and is not automatically submitted in accordance with the root rule, and issue remains valid until the real machine and the remaining authentication is completed `in-progress`.

## Module boundary and structure acceptance (2026-10-11)

The remote control of this branch achieves the migration of the program A into the exclusive managed module. The new file that was originally printed in the Legacy root directory is not bound by the module, resulting in the CI report based on the target branch `unmanaged-new-file`; Only compares upstream to omits new files that have been sent. The repairs do not add options, do not update baseline or expand upstream acceptance.

| Module                   | Root Directory                               | Duties and open borders                                                                                                               |
| ------------------------ | -------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------- |
| web-remote-relay         | `packages/shared/src/web-remote-relay`       | V2 wire schema, misclassification, evasiveness and heartbeat; schema/Pure calculator and Timer Fit Layers                             |
| desktop-web-remote-relay | `packages/desktop/src/main/web-remote-relay` | Node HTTP Non-sensitive equipment storage and transport; Main, assemble by public entrance.                                           |
| web-remote-control       | `packages/web/src/web-remote-control`        | Mobile phones, equipment display, technical transport; The page is based on a read-only contract. HTTP/Storage through port injection |
| web-remote-control-ui    | `packages/ui/src/web-remote-control`         | Desktop bullet windows, device navigation and OAuth completion event subscriptions; No second evidence.                               |
| mobile-ui                | `packages/ui/src/components/mobile-ui`       | Sharing brands, equipment icons and floor layers; Keep existing package subpaths and theme/accessible semantics                       |

Each module provides a description of best, condition, call examples, contract tests and compacts. Use of open access across modules; The type is separated from realization, avoiding the interdependence of equipment grouping and storage. Transport socket/generation And the AbortController is still the only one who owns it. Only extracts data resolution, type and independent request associated responsibilities, and does not split the status machine.

```text
OAuth owner completes credential writing → UI notification → Main rereads credentials → device transport
Mobile entry (this time AbortSignal) → terminal transport → relay → Main attachment → existing Host/CLI
Desktop continuous ───────────────────────────────────────────────────────────────
Mobile phone replayable (snapshot + gap)────────────────────────────────────────────┘
```

Main manager, Web Bootstream and the existing app payload contract continue to assume their original assembly responsibilities; The migration stays the same. SID/MID, workspaceIdentity, remoteSessionId, owner/lease CompandInbox or continuous/replayable Semantics. (b) Stopping, changing accounts and subsequent navigation continue to invalidate the old request; JWT With one-time token does not enter settings and logs.

Receiving and Inspection covers the entire branch endpoint difference: the module door is disabled from fixed statusing SHA; Check source-code import, package export, build/deploy script, spec, impact single detector and E2E Source path. Return to Reuse AUTH-08 Two Electron login, device grouping/ switching, home-only, version restoration and sharing OAuth examples; Pending does not automatically correct an example.

### Evidence of return for option A

- Five modules to complete catalogues, compacts, open access and dependent registrations; Update the package path and share the mirror. COPY, history tag route recognition, source path reading test and feacurity Map. No door-barbar exception or new baseline added.
- JSONC The solver returns with neither aliases having been created and then amended to the TypeScript parser. When the real aliases recover, finish. `mobile-ui`,`web-remote-control-ui` And already. `workspace-config-catalog` Reliance on UI fit entrance.
- Fixed status base `6295a71ff38a242af5704061fea6b3947ce7241b` The structure check is 0; 37 architecture tests, 12 new module compact tests, full-base type checks, lint, Web/Share Page Build & With CUA Version checked through.
- Select 2203 test files for the entire branch: First round 2185 file passed, 5 file failed, 2 file skipped; Node Runner 103 adopted. Failure involves an independent process that is timed out and tested across the board `#src` Overwrite, removed V1 refresh list, after migration mock/Export entrance. Following the amendment of the test boundary, a total of 61 relevant documents were adopted; The database migration or session behaviour was not modified, nor was the regression expansion selection based on full-scale testing.
- Desktop AUTH-08 Four scenarios were passed: access door restriction and remote control 401 re-certification for the use of complete reconstruction products; Then the product was re-used to verify that the registration saved failed and the logout lock failed. (a) The clamp segregates account requests to the loopback; Only hold the settings for writing locks, keep the settings for reading and writing, and ask to see the truth. `setting.update FAIL` It's not until the locks are released.
- Cellular entrance 75 items, equipment group 24 through. 12 px angles do not match, then press DESIGN The surface of the bullet window and the restoration of the corner of the top of the 16px; 390px/1024px, deep-seated themes are checked against browser assertions and screenshots in Chinese and English.
- Cellular device switching group 16, home-only 8 Group, Version 6 restored, Share Outlook 16 passed. The device switch is based on the example of the same Vite module; Develop medium heat updates to generate different modules URL , recheck with a completely new server, without changing the product state logic.

The above is a local controlled validation. E2E Maintaining; Real phone, online. OAuth/relay, Windows/Linux Real and complete Docker mirror construction is not in the current round of validation. Share Mirror Validation Local COPY Source exists and completes the real front-end production construction.

## Known limits (07)

- Old link to save before upgrade `app_version`, the gateway still loads the old V1 page. This page connects the new V2 desktop to stop on the waiting page and cannot be automatically corrected; User needs to rescan the current 2D code. New V2 page rejected by itself `hash`/`t` parameter.
- Service-end online without offline equipment `meta` content, list with `device_mid` The clip shows offline equipment and cannot be considered a reputable device that can still be connected.
- `KICKED` It also indicates that the same role is replaced with the loss of play owner and that the client cannot be directly distinguished. First delay 2-5 seconds token, second stop in 60 seconds and show `session-conflict`; As a result, two mobile phones may be taken over in a reverse way. An immediate and stable cessation strategy can be achieved when the service side separates the error codes.

## External dependency and order of issuance (07)

Following is the father ' s dependent record and no evidence of acceptance of production has yet been re-established for this mission; Production could not be declared publicly available on this basis.

| External dependency                                                            | Attribution        | Release the evidence.                                                                                                                                    |
| ------------------------------------------------------------------------------ | ------------------ | -------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Production pixcode-server Deployment V2 HTTP/WS                                | Service maintainer | Token interface no interface JWT returns 401, valid account number completed device registration and one-time token match                                |
| `/api/v1/remote/ws2` Accurate route, same MID Double-Segregation               | Gateway maintainer | No token returns 401, same MID Stable pairs. Roll and recover.                                                                                           |
| `/remote/v4` Press `app_version` Remove OSS index, resource by directory route | Gateway maintainer | The two versions load their own resources. release-manifest Back JSON I can't. SPA HTML                                                                  |
| account-plan OAuth, back-trip list.                                            | OAuth Provider     | `https://pixcode.uthakkan.in/remote/v4` and `https://pixcode.uthakkan.in/remote/v4` Registered, test environment login and jump back to the original URL |

Release order: Production service V2 gateway WS and OSS The rules for the Open White List The new version of the directory of the mobile phone page The same version of the desktop App. The gateway does not run manually before the version of the directory is supported. Current root version is `3.13.0` Overwrite Test OSS The same version of the directory must be notified to colleagues who still use the V1 desktop.

## Test environment reality receiving and inspection matrix (07)

Date of record: 2026-09-19. Target entrance is the test environment. `/remote/v4`; Implementation requires the deployment of the corresponding version of the page, log-in desktop, two real phones, two accounts, and relay rolling operator. The current session does not have access to these devices and accounts, as follows: ** Not implemented**, local fake play and browser tests are not a substitute for real machine evidence.

| scene                                             | Steps and expectations                                                                                                                                  | Status / Evidence |
| ------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------- | ----------------- |
| Scanning first login.                             | Cell phone clears test login and sweeps the current desktop 2D code sid/mid/name/app_version Resume, tweak, pair and enter.                             | Not implemented   |
| Logged in to the direct company                   | Same account cell phone scanning again, do not show login pages, match and enter the existing workspace Bridge                                          | Not implemented   |
| Uncoded Selector                                  | Opens the no Sid portal, displays the list when the latest device is not available URL Rewrite, boom, refresh and restore.                              | Not implemented   |
| Account does not match and switch account numbers | Another account open belt, Sid. URL # Attribution failed # # Toggle desktop account # # restore original # URL , and connect                            | Not implemented   |
| Another cell phone to take over.                  | Both are connected to the account. SIDRecords KICKED (a) Re-testing with the first time; Stop reconnecting and hint once the original is replaced again | Not implemented   |
| Desktop Logout and Re-entry                       | (a) The desktop logs out of the cell phone when connected; Desktop login with account number enabled records retention, re-register/reset               | Not implemented   |
| Relay scroll KICKED Restore                       | Maintainer scroll instance and trigger owner lost poach first KICKED New token Zoom Restore pairing with replayable snapshot/gap                        | Not implemented   |

Supplements per line at execution App/Page Version, Device OS/Browser, anonymous account code, time, screenshot/dissensitization log and results. No record. JWT, one-time token or evidence. Unimplemented items remain open,07 unmarked.

## Local validation record (07)

2026-09-19, based on the current working area (reserved 02-06 without submission of changes):

| Authentication                       | Results and borders                                                                                                                                                                                                                                                     |
| ------------------------------------ | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `pnpm typecheck`                     | Pass.                                                                                                                                                                                                                                                                   |
| `pnpm lint`                          | Pass, 60 warning/ 0 error                                                                                                                                                                                                                                               |
| `pnpm architecture:check --changed`  | Adopted, 0 degree; Related legacy module is not equal to run-time behavior verified                                                                                                                                                                                     |
| Directed remote return               | 15 documents, 250 adopted, covering shared contracts/QR/Heart beat, fake play, double-end transfer, manager, entrance and rpc-frame gap recovery                                                                                                                        |
| OSS / Build Tool / Serializer Return | 7 Documents, 131 adopted; Add 2 files, 25 passes after completion of mirror input for testing                                                                                                                                                                           |
| `pnpm build:web-remote-control:test` | Adopted; Existence of a bookle size and dynamic import alarm                                                                                                                                                                                                            |
| Test mirror                          | Not adopted: initial absence of Patches repaired; Try again to be private CUA Git relies on downloads, because the container does not have a warehouse that is reported to be unable to read Username and has not implemented the nginx route/binish response assertion |
| nginx and local products             | Independent packaging certification passes: entry, re-direction, static resources, illegal prefixes 404 and CMap binary responses; Use host Vite product instead of complete Dockerfile construction                                                                    |
| Test release script                  | Bash Syntax and Segregation Docker smoke Pass: Only build/push Testing mirrors, empty tag failed before calling Docker; Unreal delivery of mirror                                                                                                                       |
| `pnpm verify:pre-push`               | The order is adopted; Affected script comparison has been submitted HEAD, currently no single detection corresponding to submitted code differences, and therefore not as evidence of single measurement of the current working area                                    |
| Document and Reference               | There are 38 relative path links to modify the document; Deleted infrastructure reference and production of V1 message/cardio export, leaving negative examples of old data cleansing and rejecting old messages                                                        |
| Two-axis Review                      | Standards, no findings; Spec Found Device List & Refresh IPC The old text, amended and reviewed, adopted. The real machine and the mirror environment continue to be blocked.                                                                                           |

`pnpm test:unit` Full result: 1,923 documents passed, 1 document failed, 2 files jumped; 17,988 passes, 1 fails, 12 skips, 418.96 seconds. The only thing that fails is... `packages/desktop/test/e2eRuntimePaths.test.ts` Check out already `feedback/manual-review/pending/feedback-upload-privacy.test.ts` (b) Use of temporary pathways for nudity systems; The non-compliant note of promissory note has not been amended and the directed rerun has failed, consistent with the existing records.

The code entry and local validation were completed and the complete Docker mirror is still private CUA The seven test environment real matrixes were not implemented. The necessary authentication is incomplete and full-scale exists with an existing failure, by root AGENTS.md Retain workspace changes, not automatically submitted, 07 maintained `in-progress`.
