# Desktop Outlook Round Login

## Objective

Z. AI Login with account program Desktop no longer `pixcode://oauth/callback` As the only completed path. App Use PixCode Short-term Ouuth flow, available at the back end, to rotate the flow status after the browser has completed its authorization; Deep link remains as compatible path. It's the interfacing. `provider` Use `zai` or `account-provider`, the two share the flow life cycle, but `ready` Separates the proof field by provider. Account processer created the flow, App changed the callback from the authorized address to the old web page `https://pixcode.uthakkan.in/app/oauth/login`(test environment using corresponding test sites) `authCode/state` It's coming through. `pixcode://oauth/callback`; Host's pouring low while keeping it.

## Organisation

```text
Desktop App                 PixCode Backend                 Browser / Z.AI
    | POST /oauth/cli/init        |                              |
    |---------------------------->|                              |
    | flow_id + authorize_url     |                              |
    |<----------------------------|                              |
    | open authorize_url --------------------------------------->|
    |                             |<---------- OAuth callback ---|
    | GET /oauth/cli/poll/:id     |                              |
    |---------------------------->|                              |
    | pending / ready / failed    |                              |
    |<----------------------------|                              |
    | persist once + refresh UI   |                              |
```

double path:

```text
account provider Browser
    | authCode/state
    v
PixCode Website /app/oauth/login -----> pixcode://oauth/callback -----> Desktop deep link
                                                                    |
Desktop Host ---------------- GET /oauth/cli/poll/:id --------------+
```

Desktop Architects Network Transit Address with compile time `app_version`. Website is only more stringent than `3.9.1`, which will enable a valid version without automatic deep link to polling Bridge;`3.9.1`, lower, missing or illegal versions continue to use the original Deep Link to avoid the old version App remaining in the middle of login because it does not have the capacity to polling.

(a) The last request has a flow when the login is initiated quickly and continuously; Init response is considered stale, not to overwrite new flow:

```text
App                  init A                  init B                  Host pending
 | start A ------------>|                                              |
 | start B ---------------------------------->|                         |
 |                         |<---- A returns    |                         |
 |                         |      stale, drop  |                         |
 |                         |                   |<---- B returns          |
 |                         |                   |------------------------>| flow B
```

## Compacts and borders

- App Generate 32 byte random for each login `poll_token`, only through `Authorization: Bearer` Send, do not write logs, settings or URL.
- `init` Returned `flow_id`,`expires_at`,`server_time` and `poll_interval_sec` Save only in the Host RAM.
- App only accepts HTTPS `authorize_url`by service-end clock not yet due `expires_at`, and at least one second less than the remaining life of the low `poll_interval_sec`; Anomalous service response directly terminates and does not open an external address.
- Root Permanent Level Query Sending Flow; No network request can be generated without sending low.
- Just... `zai`,`account-provider` Use Polling; Expands the program still following the Deep Link process and does not start an empty Root query.
- account projecter browser to call back on the official network `/app/oauth/login?redirect=pixcode://oauth/callback`, do not show directly `/oauth/cli/callback/account-provider` is the successful or failed page; Modifying the callback address does not cancel Host pouring.
- `pending` Continue searching at service-end intervals;`ready` Atom landing disc once and at the end;`failed`, expiry, cancellation or business error closes the current flow.
- The adjacent polling interval uses the Host single-tone clock, and the system time callback does not prevent the next query after the expiry date.
- Flow remaining life is calculated by service-end clock, as per rule[The clock is off the clock.](#localclockskew). Host Timer clears the flow (one-way clock) of the last five minutes by the last remaining life, and later polling expired. Late calls are processed by state failure. System time jumps do not change the due time. This division does not allow for outdated responses and does not replace absolute service-end deadlines with fixed TTL.
- Unknown Poll status, field type error or problemr token's missing failed by protocol, not dropping JS type abnormal.
- `OAuthService` It's the only signer that's done. Deep link and polling results are processed in the order in which they arrive, checking, token exchange/consolidation and drop-off are all within the same boundary. When the path is successful, then the path is not verified or converted; When the path fails, the other path that has been reached continues to be handled independently and cannot be used to re-establish the failed Promise.
- When there is another path to complete, failure must await the outcome; Another success ignores previous failures. Deep link failed without canceling; Polling's terminal error ends with no available candidate or failed candidate.
- Reverted. `channel_id`,`utm_source`,`utm_campaign` Separated from login results: the current flow echo still saves parameters; Polling succeeds first, with the state's late return to the original 30 seconds to save the attribute in the heavy window, but no longer deciphers the authorization code or requests token. Error state, cancel, or return call replaced by a new flow cannot be written. Existing authorize URL Parameters, `app_version`The rules for transmission, redirect and state remain unchanged.
- Only results that still belong to the current pending low can be set aside; Cancel, switch login, old HTTP The result (including 4xx) is not to clear new flow or overwrite completed login.
- Cancel old local pending flow before new login starts; Could not close temporary folder:%sThere is no cancel interface at the current backend, cancel only the App query, and the backend follow. TTL Expiry.
- Web `/remote`, shared-host attachment, session/task Realtime with replayable restoration links.

## The clock is off the clock.

`expires_at` is the absolute time on the service clock (Unix seconds). Service blow has a life of 300 seconds, polll returns after expiry HTTP 400,`code 3004`(`invalid_flow`). Use the machine. `Date.now()` Less `expires_at` You'll take the clock deviation into account for the remaining life: the machine's faster, the X-second time-life. `300 − X` Seconds, every initialization of about 298 seconds or more is invalid and the user is unable to log in (example of 394 seconds for Windows clocks).

Init Response `data` The tape. `server_time`(service-end current time, Unix seconds), with `expires_at` Same service hour. Response Header `Date` Not part of the interface agreement, the client does not read.

```text
init response data: expires_at + server_time (same server clock, Unix seconds)
  Remaining life = (expires_at − server_time) seconds ← The local deviation is offset; when the value server_time is not returned, the local time is returned
  Host timer = min (remaining life, 5 minutes) ← monotonic clock; expiration clears flow, system time jump does not affect
Server: After expiration, poll returns 400 / 3004 ← Final judgment, press 4xx final state to end the flow
```

- The service document is written as "show offset before countdown":`offset = server_time − The time the machine received`, `This machine expires = expires_at − offset = The time the machine received + (expires_at − server_time)`. The client does not show the countdown but only starts the timer for the remainder of the life, with the same result.
- Local timing starts with the receipt of a response and is delayed by a one-way network later than the end of the service; Service end 3004.
- A single clock may be suspended during the system's hibernation, and after awakening, the service ends the expired blow.
- Expire by service-end clock`expires_at ≤ server_time`The init still refuses.
- Not returned `server_time` The old service end returned to its own time, the pre-repair behavior: fast users would still fail in this type of environment.
- The same rule applies to Host (with server form), CLI And Web `/remote` Browser login.

## Receiving scene

- Z. AI or account processor deep link not returned, pouring `ready` Still completes the login and existing coding Plan Refresh.
- Stop when you're done first. Polling ignores lateness when finished first.
- User Cancel, Start New Login, Flow `failed`, Flow does not leave the plate behind after it has expired.
- Quick start of two drops in a row, start at a later time, keep the flow effective, late old init/poll Don't cover it.
- Account program is compatible with page transfer from the former official web site, while remaining low.
- The login can still be completed in 394 seconds when the clock is faster than the service; Init, which is expired by service-end clock, still refuses to start.
- Following a system time jump or callback, flow continues to search at service-end intervals and is completed with service-end results.

### Two-way race back.

```text
Callback/poll response → Host completion queue → Verification and exchange → Save once
                          ├─ Success → Subsequent candidates are skipped (attribution remains)
                          └─ Failure → Next candidate independent verification and redemption
```

- Both arrival sequences are covered: first to success, first to failure and the other to failure.
- Can't begin to decipher the authorization code or normalize it until the candidate has finished first.
- The parameters for the attribution of arrival after the return waiting period, after the successful polling, are to be retained; The old blow parameter should not overwrite the new blow.
- Service level controlled Promise validates microtime series; Desktop E2E Through Real Host HTTP. And preload correction failed back-up UI successfully and no login failure hint. Cellular remote control does not add new OAuth entrances or modifications continuous/replayable The link.

### Callback Cancel & Wrong Attribution

- Returns when received callbacks expire due to cancellation or new flow `null`; Root silently ignores the user, success status or error hint.
- When both paths fail, each caller receives the original error of his or her path; Waiting for a backup path does not cover the diagnostic information of the first path.
- After success 30 seconds go to the heavy window by the time you return to the service. Reactions received during sending or in the window are not lost because the queue exceeds the window; New calls received at the end of the window are still rejected. Deleting, new flow segregation takes precedence over this rule.

```text
Callback received within window → Enqueue → Wait more than 30 seconds → Still save attribution
New callback received after window ended → reject
Cancel / new flow → old callback returns null → Root ignored
```
