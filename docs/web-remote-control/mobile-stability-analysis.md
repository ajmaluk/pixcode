# Web Remote Control Movement Stability Analysis

> Status: Stabilization background analysis, partial "current risk" has been subsequently repaired. The current effective structure is: shared-host Attachment + Desktop `continuous` Cell phone `replayable` Newsstream. Message resume semantics with `docs/web-remote-control/task-realtime-sync.md` and `docs/web-remote-control/web-remote-control-architecture.md` Yes.

This paper analyses the main reasons why the remote control of mobile phones is "always broken" and gives an optimisation direction for landing experience.

## Conclusions

The stabilization border that is being achieved is not a single issue. It is affected by three factors:

1. Mobile-end Web platform limits: When mobile browsers cut backstage, lock screen, system low capacity or memory stress, pages can be hidden, frozen, discarded, and neither WebSocket nor JS timers can guarantee continued operation.
2. Current mobile transport recovery strategy is rough: paired socket close will be straight-up, page-to-page refreshing missing `visibilitychange` / `pageshow` / `online` Triggered in situ recovery machine.
3. External relay and network links are at half-time risk: already completed in code `waiting` Misreporting, one-way access, relay. `INTERNAL` For practical issues, stability depends not only on the browser.

So it can't simply be because "Web technology can't work."The correct judgement is that**Web can do this function, but does not promise to maintain a real-time control connection for long periods of time on the backstage; Both product and technology realization must be designed around "real-time, backstage recoverable" designs.**

## Current Connection Model

Current `/remote` Use external play:

```text
mobile browser /remote
  -> WebSocket terminal
  -> external relay wss://pixcode.uthakkan.in/ws
  -> WebSocket device
  -> desktop main
  -> shared-host attachment
  -> existing workspace scope in the single Host Process
```

Key points:

- dsktop to `device` Role Connection Relay.
- Mobile web by `terminal` Role connects to the same relay.
- Use both ends `pair_status_query` / `pair_status_ack` Do an average of 10 seconds with a boundary 8-12 seconds jitter heartbeat; Last ACK Local watchdog triggers a reconnect when more than 30 seconds is not updated.
- PixCode Business messages are all sealed in replay `data.payload`.
- Mobile UI Passed `rpc-frame` Revert to `IMessagePassingProtocol`, reuse existing `Root`.
- Cell phones don't have independence. Agent host process; Reconnect only to recreate the bridge attachment, not destroy the ones that are still in operation. host/runtime.

Corresponding realization:

- `packages/web/src/web-remote-control/adapters/webRemoteControlTransport.ts`
- `packages/web/src/main.tsx`
- `packages/desktop/src/main/web-remote-relay/webRemoteControlTransport.ts`
- `packages/desktop/src/main/webRemoteControlManager.ts`
- `docs/web-remote-control/web-remote-control-architecture.md`

## Hard boundary of the moving-end Web

### Cut App or Cut Browser Tab

When mobile phone users cut to other Apps, the page is usually hitden. Modern browsers can further freeze or discard pages to save electricity and memory.

This will lead to several results:

- JS timer may no longer run on time, 10 seconds of heartbeats may be delayed for a long time.
- WebSocket may remain in place for some time or may be shut down by systems or network layers.
- When the page is discarded, there is no JS call back to run and restores as equal to reloading.
- `beforeunload` / `unload` Unreliable at the mobile end, cannot serve as a central mechanism for the preservation and restoration of breaklines.

External reference:

- Chrome Page Lifecycle: https://developer.chrome.com/docs/web-platform/page-lifecycle-api
- MDN Page Visibility API: https://developer.mozilla.org/en-US/docs/Web/API/Page_Visibility_API
- MDN WebSocket close event: https://developer.mozilla.org/en-US/docs/Web/API/WebSocket/close_event

### Lock screens and tabs

The screens are more radical than the regular cut backstage. Even if the browser does not shut down immediately in a short period of time, it cannot be relied upon for long periods of time.

Screen Wake Lock can improve the problem of "User is remote-controlled but mobile phone automatics", but it does not solve the backstage job of cutting App. Wake Lock only applies to active/visible documentation, and the page is hidden, equipped to be low or released in a power-saving mode.

External reference:

- MDN Screen Wake Lock API: https://developer.mozilla.org/en-US/docs/Web/API/Screen_Wake_Lock_API
- MDN WakeLockSentinel: https://developer.mozilla.org/en-US/docs/Web/API/WakeLockSentinel

## Achieving a stable border

### 1. Mobile paired socket close no more direct refreshing of pages

In the early stages of realization, `WebRemoteControlTerminalTransport` After matching received close call `reloadPage()`. Current realization has been changed to a connector:

- `connecting`
- `authenticating`
- `waiting`
- `paired`
- `reconnecting`
- `suspended`
- `kicked`
- `error`

Socket close, network changes, backstage recovery, etc. will be prioritized. `reconnecting` / `suspended` And try to recover. `reloadPage` Keeps only the point of injection for the end of the pocket, not the main policy of pairing closes.

Attention is still required:

- When recovery is too long, UI still has to be clear. reconnecting/suspended Status.
- Old RPC frame can't blindly replay, hard recovery should be aligned with reattach Bridge + snapshot.
- Business commands such as non-single still require business layers such as accepted back or accompanies, rather than relying on transport for reissuing.

### 2. Mobile has a page life-cycle recovery machine

The current entrance is listening to key life-cycle events at the mobile end:

- `visibilitychange`
- `pagehide`
- `pageshow`
- `online`
- From Chome `freeze` / `resume`

Trigger when page is restored `recoverConnection()` and adopted bridge/runtime snapshot resign to the current workspace/task. Still needing to be concerned about whether host after a long period of backstage still exists, whether relay still counts, and whether snapshot covers replayable Gap.

### 3. Desktop end remains more stable than mobile end

Automatically after socket close `scheduleReconnect()`.relay `INTERNAL` It is also seen as a retrievable error.

Mobile technical transport now available `recoverConnection()` and recoverable, but freezing, locking and system recycling in the back of the mobile browser remain hard borders. The syntax of the product should therefore remain "real-time, backstage recoverable" and no commitment can be made to backstage long-term online.

This creates asymmetrical experiences: desktop can run and continue to hold on for a long time. host/runtime; Mobile needs to restore the view through replayable stream and snapshot when you return.

### Relay has experienced a semi-term and route problem.

The current code note indicates that several types of replay problems have been encountered:

- External Relay Edge may only be pressed `query.mid` Split up, stand alone. `X-Device-ID` It's going to get the desktop and the cell phone to a different back end.
- It's in a paired session. My heart's coming back. `waiting`.
- Relay has only kept a one-way route to the desktop, and desktop has responded but cannot receive it.
- prompt refresh / relay on reconnect may be returned briefly `INTERNAL`.

These are not movement browser backstage restrictions, but stability issues at the level of relay/ network/ load balance.

### 5. HF RPC Relay channel dependent on same

Current operations RPC They're all going to play data channnel. The streammiror has been aggregated, seq Gap testing and snapshot fallback, but control messages and real-time updates are still shared in the same channel when the chain is shaking.

Risk:

- A large number of UI stream Africae may affect the delay in responding to control category requests.
- It is hard to know if the top is not processed, relay is broken in one direction, or Mobile is not available after the end of time.
- A replayable stream's Gap can go back to snapshot, but transfer level RPC Africa is still not universal replay.

## User-discoverable breakup scene

| scene                                  | Main causes                                         | Current Performance                       | Optimizing direction                                                              |
| -------------------------------------- | --------------------------------------------------- | ----------------------------------------- | --------------------------------------------------------------------------------- |
| I'll be back in a few minutes.         | Page / frozen / socket close                        | Refresh or Failed Pages                   | Automatically reconnect and resume when the front desk is restored workspace/task |
| I'll be back after the phone's locked. | The tab caused the webSocket disconnect or JS pause | Refresh, jam or hint                      | Wake Lock+Restore                                                                 |
| Move Network From Wi-Fi Cut 5G         | TCP/WebSocket Disconnect                            | Request timeout or failure                | `online` Event trigger + request                                                  |
| Relay twitch                           | relay close / INTERNAL / Waiting Misreporting       | desktop may recover, mabile may fail      | Mobile with an equal reconnective policy                                          |
| Relay One Way                          | Mobile sent, not received delsktop response         | bootstrap/list Timeout                    | Request Level Overtime Diagnosis + Rebuild                                        |
| Another phone scan.                    | relay kick / session conflict                       | The cell phone is currently being kicked. | Failed to stay final, but the text explains why                                   |

## Recommendations for optimization

### P0: The backstage will be cut off and processed.

Target: Don't let the user think it's irrecoverable.

Recommendations:

1. Save minimum recovery status when page enters hidden:
   - `deviceSid`
   - `currentWorkspaceKey`
   - `currentTaskId`
   - `bridgeSessionId`
   - Last successful time
   - Last received date
2. Restore when page returns / pagehow / line:
   - Check socket readyState.
   - If socket is not available, create a new terminar socket.
   - Waiting for pair matched.
   - Redeal `bootstrap-request`.
   - Press Saved workspace/task Let's go. `workspace-bridge-open`.
   - Render Root or trigger snapshot reload.
3. UI display clear state:
   - "Connect has been suspended"
   - "Recovering remote control"
   - "Recovery failed, please recode"

Key principles: Backstage does not commit to live online, but front desk recovery should be as automatic as possible.

### P0: Modify Mobile Transport close policy

Target: already paired close does not simply refresh.

Suggested new status:

```ts
type WebRemoteControlTerminalTransportState =
  | "idle"
  | "connecting"
  | "authenticating"
  | "waiting"
  | "paired"
  | "reconnecting"
  | "suspended"
  | "kicked"
  | "error";
```

Policy:

- `KICKED` / `AUTH_FAILED` / `DEVICE_NOT_FOUND`: Final failure.
- `close` / `error` / `desktop-bootstrap-timeout`: Enter `reconnecting`- Impressive retreat.
- `document.hidden`: Enter `suspended` Stop the high frequency operation and save for recovery.
- `document.visible`: Try to recover immediately.

Pending request:

- The request is: `bootstrap-request`,`workspace-list-request` You can automatically play.
- Cut Bridge: can play but promise `bridgeSessionId` The old and new relationship is clear.
- RPC Africa: Not blindly replay, dependent on the upper layer snapshot reconnection.

### P0: Add Breakout Diagnostic Log

Objective: To allow "always broken" to be attributed.

Mobile side suggests recording security metadata:

- transport state transition.
- WebSocket close `code` / `reason` / `wasClean`.
- `document.visibilityState`.
- `navigator.onLine`.
- Hidden duration.
- Last sent/ given payload time.
- Type of pending request and timeout.
- pair status ack: `matched` / `waiting` / `kicked`.

Log Note:

- Unrecorded QR URL Original.
- No record. `hash` / `passHash`.
- Not recorded Payload Original JSON.
- HF stream/rpc frame records only count and length, not text.

### P1: Add front desk Wake Lock

Objective: To reduce "user is watching remote-controlled pages, but automatic cellular screens cause disconnections".

Recommendations:

- Yes. `/remote` Request after entering active Bridge `navigator.wakeLock.request("screen")`.
- UI provides access to switch off, e.g., " Keep screens bright ".
- WakeLockSentinel `release`, automatically reapply on page visible.
- Do not support the silent downgrading of Wake Lock, prompting the user to keep the screen open.

Boundary:

- Wake Lock can't backstage guard.
- Low power, low power mode, hidden page will be released by the system.

### P1: Use snapshot priority when restoring

Target: The mission continues to run during the breakout period, and the user can see the state of the art when he returns.

Recommendations:

1. Terminal restores made, opens the Bridge first.
2. Bridge ready to pull:
   - workspace task list
   - active task snapshot
   - Now ask runtime status
3. Resubscribe to dynamic task event if own run is still running.
4. If there's a Gap, not every chunk, wait for the tape. `runtime.streamWatermark` the snapshot covers the gap and continues with follow-up.

This corresponds to the existing Realtime sync document: replayable stream is responsible for running-state continuity during breakback recovery, and snapshot is responsible for final consistency and large gap alignment.

### P1: Relay Layer Increased Connectivity and Observability

Objective: To distinguish between normal reconnectivity, late arrival of old connections, one-way access and misalignment of route.

Suggests that the security metadata be added to the play/ app payload:

- `connectionId`
- `connectionGeneration`
- `lastPairMatchedAt`
- `lastHeartbeatAckAt`
- Device and terminal. `mid` Route
- Replay close reason

Mobile and desktop logs use these IDs to connect to a break.

### P2: Control request and stream frame hierarchy

Objective: To give priority to ensuring user response when links are blocked.

Recommendations:

- Add app payload:
  - high: permission response, stop generation, workspace switch
  - normal: bootstrap, workspace list, platform request
  - low: stream mirror batch
- Relay, if you support the queue, forward high / normal first.
- Continue to merge when sending mirror bats, suspend mirror if necessary, keeping snapshot only when the mabil is invisible.

### P2: PWA / Installation state optimization

Objective: To improve access and front-office experience, but not as a back-office survival programme.

Recommendations:

- Add Web App Manifest to add to the main screen.
- Decrease browser UI interference in standalone mode.
- Saves the last remote recovery status.

Boundary:

- iOS / Android PWA And we can't guarantee the long-term survival of the backstage WebSocket.
- PWA No substitute for the original App's backstage execution capability.

## Recommended order of implementation

1. ** Diagnosis log first **: first, add a visuality, close code, pending request, pair status log, confirming what type of scene the user breakup is.
2. **mobile close without refreshing**: replace paired close with `reconnecting`, to keep the failure page only to give the error unrecoverable.
3. ** Front desk recovery machine**: autorehabilitate/ pageshow/ online workspace/task.
4. ** Wake Lock**: Reduction of breakout from front-station plaque.
5. **Relay Observability**: supplementing submission and shell logs.
6. **payload classification and recovery agreement**: Optimization of high frequency stream and control of news-blowing problems.

## Acceptance and inspection standards

### Manual scene

1. Cell phone scan into remote control, cut to the other App 30 seconds and return to the same automatically workspace/task.
2. Cellular scans go into remote control and are unlocked after 1 minute, and should be automatically restored or shown as a clear re-tryable state.
3. Cell phone. Wi-Fi / The cellular network should be automatically reconnected and should not go directly to the permanent failure page.
4. Desktop end replay resumes after short break, mobile should not have to recode.
5. When the other cell phone sweeper kicks out the current cell phone, the current cell phone should show the session condition and should not be interconnected indefinitely.

### Automation testing

It is suggested to add the following additional metrics:

- Paired after close enter reconnecting, not reloading.
- `visibilitychange hidden -> visible` Trigger.
- `online` Event trigger.
- Wait rest after recover.
- `KICKED` No reconnection.
- `AUTH_FAILED` No reconnection.
- pending RPC No blind replay.

### Observation indicators

Recommended statistics:

- Mobile technical socket closes and close code distribution.
- idden post-disconnect ratio.
- Auto-recover success after visible.
- recover averages time.
- bootstrap / workspace-list / workspace-bridge-open Timeout rate.
- relay `waiting` After paid.
- Replay single number of routes suspected: mobile request sent, desktoop accessed sent, but mobile timeout.

## User-oriented narrative recommendations

You can specify in remote control pages or in help documents:

> Cellular Web remote control is suitable for the front desk to operate in real time. Mobile browsers may suspend connection when switching to App, lock screens or networks; Back to Page PixCode will automatically restore to the nearest workspace and task. In order to gain a more stable experience, keep the front desk on the page as much as possible and allow the screen to remain bright.

It's better to match the real boundaries of moving Web than to commit to a continuous line, and to reduce user misperceptions.

## P0 Landing status

First P0 stability optimization achieved:

1. Add mobile technical transport `reconnecting` / `suspended` Status.
2. Matched socket close without page refreshing, reconnecting and triggering botstream after re-paced.
3. `/remote` Listening `visibilitychange` / `pagehide` / `pageshow` / `online` / `freeze` / `resume`, pause the heartbeat while the page is hidden, and rebuild the triminal socket when you return to the front desk or the network.
4. The diagnostic log records only safe metadata: state flow, close code/reason/wasClean QRs are not recorded. URL, hash, passHash Or business payload text.
5. Supplemented automation test covers paid close without refreshing, hidden covered, visible/pageshow/online recover.

Wake Lock, play coordination generation, payload ownership and complete replay; These require UI switches or relay/app Payload protocol extension, recommended P1/P2 Independent push.
