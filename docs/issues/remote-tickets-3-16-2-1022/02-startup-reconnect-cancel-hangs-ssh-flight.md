# After start of reconnecting cancelled SSH flight permanently hangs up and the device is "connecting"

Status: done

belong to:[01 Dispensary records](01-ticket-triage.md). Worksheets: ZCT-2112827425880723456. Line number by `v3.16.2` Yes.

## phenomena

One for Windows users SSH Under the device, all four items are shown as " connecting ", and the details card is stopped at " Connecting Device 1/4 Step. 25 minutes 54 seconds ". Users restarted seven times (including reloading) the same day, and they are stuck each time. Manual connection and cancellation are invalid and can only be restarted.

## Mechanisms identified

```text
Start reconnection runStartupReconnectBatch (host/index.ts:4112-4128)
 └─ Promise.race([connect({signal}), 10s timer])（sourceServerConnectionManager.ts:434,451）
     └─ 10s to: reject outer layer + abort (:462-465) ← Only end outer layer waiting
         └─ abort → adapter.cancel → backend.dispose → client.end() (transportAdapter.ts:473-487; ssh-backend.ts:612-626)
             └─ ssh2 1.17.0: The socket is closed after receiving the banner (sawHeader=true)
                 ├─ No emit error (client.js:745-756 only reports "Connection lost before handshake" in !sawHeader)
                 └─ Clear 60s readyTimeout (client.js:806-818)
                     └─ ensureConnected only listens to ready/error (ssh-backend.ts:198-199) → never ends
 └─ flight remains in connectFlights and is only deleted after settle (:386-410)
     └─ Subsequent wizard/project line connections are all join: await existingFlight.promise (:371-372), no deadline, no response to your own cancellation
 └─ The device status stops at bootstrapping → all project lines are "Connecting"; the timing starts from the first log of this operation.
```

- Log: 16:18:12 (+08:00)`startup reconnect timeout … transport=ssh phase=probe elapsedMs=10002` is the last relevant log of the device; And then there was no change in the state. `getSnapshot`(a) Not once thereafter; The 16:18:31 wizard connection join goes in, 16:18:53 cancels only those who wait. None in the afternoon. `[ssh] client error`(dispose after the error was swallowed, `ssh-backend.ts:106-110`).
- Recurring (real) v3.16.2 Module + ssh2 1.17.0 Server: delay authentication 30s, 2s `probeSourceServer()` 75s and then hangs; Do not cancel the 60s normal handshake timeout; After authentication is completed, cancel the normal end.
- Specification: r3 Master Specification §7.1 provides for the start of a single reconnection 10s, only once, after time has passed `failed`, the user can retry manually; `transportAdapter.ts:478-479` Annotation also says "Follow-up manual retry to create a new transport". Realization is not in line with both.

## Unknown

- Far SSH Why does the authentication exceed 10s each afternoon (8.3s, 16.9s successful in morning connection manually)? User required `ssh -vvv` Phased time.

## Recover direction

1. `SSHBackend.ensureConnected`: Received before certification is completed `close`/`end` Time reject; `dispose()` Lets the hung-up connection fail immediately. This is the first mistake.
2. Manager: Start the time after time and then flight is really over, or take it from `connectFlights` Remove; The join side has to respond to its signature and has a deadline.
3. The probe command itself is open (the hangup of a remote command after authentication is equally open-ended) and closed.
4. UI: info level `canceled` And the tail will be final. `connectionLog.ts:63-69`,`RemoteConnectionConnectingStep.tsx:132-133`) or continue on time.
5. 10s The start-up budget is short for slow authentication mainframes and adjustment is a product decision and is not covered by this restoration.

## 3.16.3 Status

The repair line (2026-10-22) was not repaired at the time of the session: `617231508b`,`b7d49b4904`,`9c555e6784`(provided the equipment is online)`b7d7ddd3c8`♪ I'm not going to shake hands ♪`3f0aa63628`(Reform only) not covered; origin/staging and origin/main The same paragraph code. Since then, repairs have been made in this branch, as recorded below.

## Authentication requirements

- Single measure:`ensureConnected` When close after banner; Starts the timeout before flight is removed and subsequent connection is created.
- E2E: Real sshd packagings delay authentication beyond 10s, overwrite "starting time-out device failed manual connection successfully" and check sidebar lines and details cards.

## Temporary circumvention

Setup & Remote Device & & Close "Auto Reconnect on Start" & Restart PixCode Manual connection (manual connection with 60s readyTimeout).

## Implementation record (2026-10-22)

- Repair (Preparation)`packages/server/src/remote/ssh-backend.ts`):`ensureConnected` It's not like we're going to be able to get a chance to get a chance to check out the link. `dispose()` Make it fail immediately (continues)SSH Backend has been released and cannot be reconnected") and removed ready/error Listening. Manager Exists catch/finally Write it back. `failed` , and remove the flash, and then the manual connection attempt. Original `handleReady` In the middle of the paragraph, the branch "after release is late" is no longer available and is deleted.
- Zoom in: No ssh2 `close` The event determined that "the service was disconnected before authentication was completed". Old connection when the same ssh2 client is reconnected `close` It may be late and cannot be distinguished from the current attempt (single test of the return of the "same backend cut-off reconnection"). There is no evidence of a worksheet for this route, which is retained as a residual risk.
- Not done: start 10 seconds budget adjustment (product decision); Probe commands its own deadlines; Information Level `canceled` UI time. None of these were related to the trigger condition of the worksheet.
- Authentication:
  - Monometric `packages/server/test/sshBackend.test.ts`"Accreditation is in progress to release backends, the connection in transit is immediately unsuccessful": real ssh2 Server, release when authentication is suspended; Hanged up in 3 seconds before repair and immediately failed after repair.
  - E2E `conversation-session-ssh-remote-startup-reconnect-slow-auth`(pending, machine Docker) SSH linux/arm64Faraway. PAM Delay of 50 seconds: Reactivation of approximately 9.5 seconds of equipment after repair failed, point "retry" about 1 second on line; Recovering is still "connecting" for 25 seconds. Proof, run. See the overlay matrix. R3A-STARTUP-SLOW-AUTH.
