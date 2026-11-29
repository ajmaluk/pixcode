# Composer Voice Input

Click the microphone in the Composer and speak; recognized text is written directly into the composer. Recognition is performed by pixcode-server's ASR API, with the protocol in the pixcode-server repository's `docs/asr.md`. This feature does not modify pixcode-server code and depends only on its existing capabilities.

## Scope

- The first version supports desktop (Electron) only. Web and mobile remote control do not show the button.
- Available only to signed-in users. The button is hidden when signed out; it appears or disappears as sign-in state changes.
- When the composer is unavailable, voice input is unavailable with it: the microphone button is disabled (grayed out) and the shortcut does not respond. "Unavailable" means two cases:
  - Composer disabled: session connecting, draft runtime rebuilding, withdrawn queue message awaiting confirmation, switching targets, remote unavailable. The composer is then not editable and cannot send, and voice input cannot write into it either.
  - The Composer is replaced and hidden by an approval or Q&A card. The button is then invisible, and the shortcut must not enable the microphone while the user cannot see it.
- Uses `realtime` mode without specifying a provider; the server's `default_provider` decides.
- Recognition language follows the UI language: `zh-*` uses `zh-CN`, everything else `en-US` (Volcano realtime supports only these two).
- The product gives no extra notice about whether recordings are retained by the server.

## Entry point

- The microphone button sits in the Composer's right toolbar, to the left of the send / stop button. It is an icon button `size="icon-md"` with lucide `Mic`, carrying a `ControlHintTooltip` and `aria-label`.
- Shown only in the main Composer. Inline edit boxes for user messages do not show it.
- While recording, the button expands into a capsule (`rounded-full`, borderless, light blue background `bg-voice-input-surface`), with a volume waveform on the left and a stop button on the right:

  ```text
  Idle:            [🎤]
  Connecting / recognizing:  ( ··········· ◌ )   Waveform rests at the lowest level (dots), button shows a Spinner
  Recording:          ( ·▎┃▍·▎·┃·▎·  ■ )   Bar heights follow microphone volume, button is a stop square
  ```

  - The waveform is 10 rounded bars 3px wide, with total width at most 3 times the button width. Each bar represents one 100ms audio chunk's peak, with new data entering from the right and moving left. Volume maps from -50 dBFS to -10 dBFS to bar height: 3px dots at silence, 14px maximum. The waveform is `aria-hidden`.
  - Colors use DESIGN.md's Voice Input Recording tokens (sky palette): capsule background `--color-voice-input-surface` (light sky-100 `#e0f2fe`, dark sky-950 `#082f49`), bars and stop square `--color-voice-input-wave` (light sky-600 `#0284c7`, dark sky-300 `#7dd3fc`). No red or destructive colors, and no borrowing tokens meant for other uses.
  - The stop button is a ghost button containing a solid rounded square in `--color-voice-input-wave`. Its accessible name is "Stop recording".
  - On click, the capsule expands leftward from the button: the waveform area's width transitions from 0 to content width while background and opacity fade in, over 200ms ease-out, with left-side controls moving smoothly. With system reduced-motion on, it shows directly.
  - The waveform updates only inside its own component (about 10 times per second) without triggering Composer re-renders. Transition animations are cancelled when system reduced-motion is on.

- When toolbar space is insufficient, the button compresses per the `composer-toolbar-layout` rules without wrapping separately.

### Shortcut

Default `CmdOrCtrl+Shift+D` (macOS ⌘⇧D, Windows / Linux Ctrl+Shift+D), command ID `toggleVoiceInput`, rebindable on the settings page. See `docs/desktop/shortcut-settings-spec.md` §5 and §12.7 for the command table and yield rules.

- One press matches clicking the microphone button (`toggle`): starts recording when idle, ends it while recording. Escape cancellation is unchanged.
- During "recognizing" it matches the button and does not respond at all: no key interception, no focus movement.
- On press, focus moves to the composer first, then `toggle` executes. When focus is already in the composer the cursor does not move; pressed from outside the composer, the cursor restores to the editor's last selection (at the end when there is none).
- Effective only while the microphone button is shown and available (see the unavailable cases in "Scope"). Long presses do not repeat-trigger, and it does not trigger during IME composition or while recording shortcuts on the settings page.
- When the user rebinds it to a plain Shift + printable character (such as `Shift+D`), it uses the same exemption rule as global shortcuts: with focus inside editable elements (composers, find boxes, terminals, etc.) it does not trigger and the character types normally; with focus in non-editable areas it triggers as usual.
- The microphone button's tooltip shows the currently effective shortcut; unassigned shortcuts are not shown.
- When the user has explicitly bound this combination to another command, voice input yields: the shortcut shows "Unassigned" on the settings page, the key triggers only the user's bound command, and no hint is shown.

One window may host multiple Composers at once (split panes, sidebar auxiliary conversations, hidden workspaces). Key events go to only one Composer, judged by the conversation area containing the event target:

```text
keydown (window capture)
  │
  ├─ Event target inside a conversation area (SessionPane root)
  │     └─▶ Handled only by that area's Composer (including non-focused split panes and sidebar auxiliary conversations)
  │
  └─ Event target outside every conversation area (sidebar task list, blank page areas, etc.)
        ├─ Target inside a dialog (role=dialog / alertdialog)──▶ Not handled
        └─ Otherwise handled only by a Composer that "can receive out-of-area keys":
             workspace visible + main-area focused pane + right panel closed
             (the same judgment as out-of-area Escape for stopping generation, `focused && allowEscapeStopOutsidePane`)
```

- With the right panel open, the main area and auxiliary conversations may both be in focused states, so out-of-area keys cannot determine a target and are not handled. Pressing the shortcut inside any conversation area still works then.
- No new state is added: the judgment reads only DOM ownership and SessionPane's existing focus properties.

## Interaction

1. Click the button to start recording. On first use, macOS shows the system microphone authorization prompt. Clicking the button does not make the composer lose focus or cursor.
2. On the first server `result`, recognized text is inserted at the cursor (appended at the end with no cursor); this text is called the "voice text". Each later `result` replaces the voice text with the complete text rather than appending, keeping the cursor at the voice text's end.
3. Click the button again to end recording. The button enters the "recognizing" state. The capture side first flushes and sends the tail chunk under 100ms, then sends `finish` and waits for the server's `completed`. The audio byte count the server receives matches the captured byte count.
4. On `completed`, the final text replaces the voice text, which becomes ordinary text. Empty final text deletes the voice text.
5. Nothing auto-sends.

### User starts typing or clicks send: same as clicking stop

While recording, user edits to composer content (typing, IME, paste, delete, undo) or clicking send / pressing Enter follow the same flow as the stop button: stop capture, send the tail chunk and `finish`, wait for the server's `completed`, and replace the voice text with the final optimized text.

When the user starts typing:

- The button enters "recognizing", temporary results arriving afterwards no longer write into the editor, and the user can keep typing.
- After the final result arrives, only the voice text itself is replaced. Content the user typed at the voice text's end or elsewhere is kept, and the cursor does not move.
- When the user edited the middle of the voice text, the final result is not written and the user's version is kept.
- When the user starts typing before the first recognition result arrives, the final text inserts at the cursor position from recording start (speech preceded typing) without moving the cursor. Content before the start position changed by the user (for example, text inserted or deleted before it), or the node containing the start position no longer existing, counts as invalid, appending at the end instead.
- No hint is shown.

When clicking send:

- Wait for the final result to write into the editor first, then read the draft and send, with the optimized text as the sent content.
- After waiting ends, send per the latest state at that moment: attachments, web elements, and other references added or removed during the wait, connection availability, and runtime blocking all follow the state at wait end. With the connection down or the runtime blocked, nothing sends.
- During the wait the button shows "recognizing", and repeated send clicks do not send repeatedly. Wait duration is bounded by the server finish timeout (15 seconds, 40 seconds for GLM).
- On recognition failure, send the editor's current content (already-written temporary text) and show the failure reason.
- Switching conversations or workspaces or unmounting the Composer during the wait aborts this send, reading and sending nothing. The original conversation's temporary voice text stays in its draft for the user to resend later.

Merely moving the cursor or selecting text is not an edit and does not affect recording.

Judgment method:

- User edits trigger the editor's non-programmatic updates (`onUserInputStart`), by which voice input ends recording.
- When a user edit and a recognition-result write merge in one editor commit, the former cannot be identified separately. Before writing, check whether the voice text node starts with the last written text; a changed opening rejects the write and is handled as the user starting to type.
- The voice text is an independent text node that does not merge with adjacent text. Typing with the cursor at the voice text's end appends characters into the same node; writes replace only the last written opening, preserving user-appended suffixes as-is.

Undo: the first write forms its own undo record, with later temporary results merging into it. The final result written after the user starts typing forms its own undo record, not merged with user input.

### Cancellation and ending

| Situation                                                                | Voice text                                            | Server                      |
| ------------------------------------------------------------------------ | ----------------------------------------------------- | --------------------------- |
| Click stop                                                               | Replaced with final text                              | `finish`                    |
| User starts typing                                                       | Replaced with final text, user input kept             | `finish`                    |
| Click send / Enter                                                       | Replaced with final text, then sent with the message  | `finish`                    |
| Escape during recording or recognition                                   | Voice text deleted; user input appended after it kept | `cancel`                    |
| Switch conversation, Composer unmount, window close                      | Temporary text kept (saved with the draft)            | `cancel` / connection close |
| Composer becomes unavailable (disabled or hidden by an interaction card) | Temporary text kept (saved with the draft)            | `cancel`                    |

Written voice text saves with the draft. If the app exits mid-recognition, the restored draft is what the user last saw.

### Failure

All failures return to idle, hint the user with a toast (macOS / Windows permission denial uses the guidance popover instead; see "Microphone permission"), and write to the background log. Already-written voice text remains as ordinary text. Failures do not auto-retry.

#### Microphone permission

After the button is clicked, the main process checks system permission first, then calls `getUserMedia`. System permission state comes from `systemPreferences.getMediaAccessStatus("microphone")`, supported on macOS and Windows but not Linux.

| System  | Judgment                 | Handling                                                                                                                                                                                                               |
| ------- | ------------------------ | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| macOS   | `not-determined`         | Call `askForMediaAccess("microphone")` to show the system authorization prompt. Allowing continues; denial is handled as `denied`                                                                                      |
| macOS   | `denied` / `restricted`  | Show the permission guidance popover (below), offering "Re-authorize" and "Open System Settings"                                                                                                                       |
| Windows | `denied`                 | Show the permission guidance popover offering only "Open System Settings" (`ms-settings:privacy-microphone`). The text explains both "Microphone access" and "Allow desktop apps to access your microphone" must be on |
| Linux   | No system permission API | No pre-check. `getUserMedia` failures follow the device-error handling below, with toast hints only                                                                                                                    |

When system permission shows allowed but `getUserMedia` throws `NotAllowedError`, handle it as that system's `denied` (this can happen on Windows with "Allow desktop apps to access your microphone" off).

##### Permission guidance popover

macOS's microphone list has no "+" button; only apps that requested permission appear in the list. After the user clicks "Don't Allow", or the system denies without a prompt (signing-identity changes, old versions missing entitlements, etc.), `askForMediaAccess` never prompts again. Users may not find PixCode in Settings. macOS therefore offers "Re-authorize": reset only PixCode's own microphone record, then request once more so the system prompts again.

The popover anchors to the microphone button (`Popover`, `bg-popover`, `rounded-xl`) and does not auto-dismiss. Clicking outside it or pressing Escape closes it. Opening and closing move no focus: focus and cursor stay in the composer, consistent with "clicking the button does not steal composer focus".

```text
macOS                                                         Windows
┌──────────────────────────────────────────┐                  ┌──────────────────────────────────┐
│ Microphone permission needed                            │                  │ Microphone permission needed                    │
│ Click "Re-authorize" and choose "Allow" in the system prompt │                  │ Turn on both "Microphone access" and…    │
│              [Open System Settings] [Re-authorize]    │                  │                    [Open System Settings] │
└──────────────────────────────────────────┘                  └──────────────────────────────────┘
```

The "Re-authorize" flow completes entirely in the main process:

```text
Renderer clicks "Re-authorize"
  │  IPC pixcode:reset-microphone-access
  ▼
Main: read current state
  ├─ granted (e.g. the user already enabled it in System Settings)───────────────▶ granted (no tccutil)
  ├─ restricted (MDM-managed)──────────────────────────────▶ failed
  ├─ Packaged build: /usr/bin/tccutil reset Microphone <bundle id> ── failure ─▶ failed
  │   (bundle id read from the current App's Info.plist; dev builds skip this step)
  ▼
Main: re-read state
  ├─ granted ───────────────────────────────────────────▶ granted
  ├─ not-determined ─▶ askForMediaAccess ─▶ system prompt ─┬─ Allow ▶ granted
  │                                                    └─ Deny ▶ denied
  └─ Still denied (the current process still uses the old authorization result)──────────────▶ restart-required
```

| Result             | Popover                                                                                                                                                    |
| ------------------ | ---------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `granted`          | Close the popover and toast "Microphone permission enabled". Recording does not auto-start; the user clicks the button again to start                      |
| `denied`           | Keep the popover content unchanged                                                                                                                         |
| `restart-required` | The popover changes to "PixCode needs to restart", offering "Restart PixCode" (`DesktopCommandIds.RelaunchApp`). Clicking the button after restart prompts |
| `failed`           | Open the system microphone settings page, keeping the popover                                                                                              |

- Only PixCode's own bundle id microphone record resets, without affecting other apps or permissions. The user must still click "Allow" in the system prompt; the user's choice is never bypassed.
- Dev builds (unpackaged) share the bundle id `com.github.Electron` across all unrenamed Electron apps, with TCC records saved by path; resetting by bundle id is ineffective and would affect other projects, so `tccutil` is skipped and only the later state judgment runs.
- Whether a restart is needed is decided by the post-reset state, not timeouts or timers: still `denied` means the current process cannot read the reset result.
- When already `granted`, no reset happens, avoiding deleting authorization the user just gave.
- Resets serialize in the main process: while a previous "Re-authorize" is unfinished, later requests (for example from another split-pane composer) wait for the same result instead of running `tccutil` or requesting system authorization concurrently.
- Dev builds skip `tccutil` and likewise return `restart-required` when the state remains `denied`, though it stays `denied` after restart. This affects dev builds only; the path is kept so E2E can cover the "restart needed" popover.
- "Restart PixCode" failures write a `warn` log, keeping the popover.
- While the popover is open, the window regaining focus (the `window` `focus` event) rechecks permission once. A `granted` result closes the popover and toasts "Microphone permission enabled". This is event-triggered, not polling. After enabling the switch in System Settings and returning to PixCode, the popover closes automatically.
- After macOS permission changes in System Settings, the current process sometimes still reads the old state. Clicking "Re-authorize" then enters `restart-required`, taking effect after restart.
- Logs: main's `info` records reset results (`reset microphone access result=…`), with `tccutil` failures at `warn`. No path information beyond the bundle id is recorded.

#### Devices and capture

| Cause                               | Judgment                                                       | Hint                                                                                                                                                                                                 |
| ----------------------------------- | -------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| No microphone                       | `getUserMedia` throws `NotFoundError` / `OverconstrainedError` | No microphone detected; connect a microphone and retry. macOS / Windows include an "Open Sound Settings" button (`x-apple.systempreferences:com.apple.preference.sound?input` / `ms-settings:sound`) |
| Microphone in use or cannot open    | `NotReadableError` / `AbortError`                              | The microphone is unavailable and may be in use by another app. macOS / Windows include an "Open Sound Settings" button                                                                              |
| Linux permission or device issues   | Any error above on Linux                                       | Same copy as above, plus checking PulseAudio / PipeWire input devices. Linux desktop environments have no unified settings-page address, so no jump button shows                                     |
| Device disconnects during recording | Audio track `ended` event                                      | The microphone disconnected and this recognition was cancelled                                                                                                                                       |

#### No sound recorded

The renderer counts this recording's peak level during capture. At recording end it judges by the rules below, after which it neither waits for nor discards server results:

| Cause                                 | Judgment                                                                        | Hint                                                                                                                                                                         |
| ------------------------------------- | ------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Captured audio is all digital silence | All sample values are 0                                                         | No microphone sound received. Usually system permission is off or the wrong input device is selected, with an "Open System Settings" button (same as the permission section) |
| Volume too low                        | Peak below -50 dBFS                                                             | No sound detected; check whether the microphone is muted or too far away                                                                                                     |
| Recording too short                   | Sent audio under 300ms, or the server returns `empty_audio` / `audio_too_short` | Speech was too short; please retry                                                                                                                                           |

All three cases send `cancel` to the server to end the session without waiting for recognition results. Already-written voice text is kept.

#### Nothing recognized

Sound is normal but the server's `completed` text is empty (after trim): hint "Nothing was recognized; please move closer to the microphone and speak again".

#### Server failures

| Stage                                         | Cause                                                                             | Hint                                                                                                                                                                                                                                                                                             |
| --------------------------------------------- | --------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| Request ticket                                | Network error, timeout                                                            | Cannot connect to the speech recognition service; please check the network                                                                                                                                                                                                                       |
| Request ticket                                | HTTP 401 `unauthorized`                                                           | No separate hint. Ticket requests carry the current `pixcodejwttoken` through `NodeApiClient`, and 401 enters the global sign-in expiry flow: sign-in state clears and a "Sign-in expired" dialog appears with a sign-in button. After sign-in state clears, the microphone button hides with it |
| Request ticket / WS event                     | `rate_limited`, bodyless 429                                                      | Speech recognition is busy; please try again later                                                                                                                                                                                                                                               |
| Request ticket / WS event                     | `unavailable`, `upstream_unavailable`, HTTP 503                                   | The speech recognition service is temporarily unavailable; please try again later                                                                                                                                                                                                                |
| WS event                                      | `upstream_timeout`                                                                | Speech recognition timed out; please retry                                                                                                                                                                                                                                                       |
| WS event                                      | `audio_limit_exceeded`                                                            | The single-recording duration limit was reached; recognized text has been kept                                                                                                                                                                                                                   |
| After WS handshake succeeds, before `started` | Through an HTTP proxy, the connection closes abnormally (no close frame received) | Cannot connect to the speech recognition service through the HTTP proxy. Confirm the proxy supports WebSocket, or add the service address to "Addresses that do not use the proxy" and restart the app                                                                                           |
| WS handshake                                  | Failure (including 403)                                                           | Speech recognition failed; please retry                                                                                                                                                                                                                                                          |
| WS                                            | Connection drops before `completed`, or other error codes                         | Speech recognition failed; please retry                                                                                                                                                                                                                                                          |

Basis for the proxy row: after the WS handshake succeeds (`onopen`) and before `started`, the server's failure paths always send an `error` event first, then a close frame (1011). The client receiving neither and seeing only an abnormal close (1006) means frames were dropped in the middle. Through a proxy, that middle node is the proxy. Actual case: the user set a local MITM capture proxy (custom CA), ticket requests succeeded, and WS dropped with 1006 after about 5 seconds each time, matching the server's start 5s timeout. Whether a proxy is used is decided by the Host network transport's routing result when establishing the WebSocket, not judged separately by voice input. Handshake failures are not this row: the server rejects at the handshake stage with an HTTP status (invalid ticket, disallowed Origin, e.g. 403), the client sees only 1006 with no status code and cannot tell proxy from server rejection, so even through a proxy it is handled as "Speech recognition failed; please retry". The Host uses undici 6's WebSocket, where a rejected handshake triggers only `error`, not `close`, so a pre-handshake `error` ends this recognition directly (log `stage: "handshake"`) without waiting for `close`. Drops after `started` and direct-connection drops follow the generic failure handling.

#### Logs

Each failure writes one log entry for troubleshooting by `attemptId` and server `session_id`.

- Host (`createServiceLogger("voice-input")`):
  - `info`: session start (attemptId, language), WS handshake success (`socket open`: attemptId, whether proxied, duration), session end (result type, duration, bytes sent, `audio_duration_ms`, server `session_id`, `provider`).
  - `warn`: recoverable failures, such as ticket request failures (HTTP status, `error_code`, `logid`), WS error events (`code`, `retryable`), and drops before `completed` (close code, `wasClean`, whether the handshake succeeded `opened`, whether proxied `viaProxy`). `opened=false` means handshake failure (`stage: "handshake"`); `opened=true` without `started` means the connection dropped after handshake (`stage: "socket"`).
  - `debug`: each audio chunk, each `result` length, and Host RPC middleware's per-call success logs for `voice-input.sendAudio` (`packages/desktop/src/host/rpcLogLevel.ts`). `sendAudio` failures and `start` / `finish` / `cancel` still record at their original levels.
- UI (`logger.lifecycle` in `packages/ui/src/logger.ts`, persisted in production builds too; ordinary `logger.*` is a no-op in production builds): start (attemptId, system permission result), failure (classification, `getUserMedia` error name, stage), capture end (peak level, duration, captured bytes), cancellation and stop reasons (Escape, send, user input, voice text modified), completion (text length). Each recording has only a few entries.
- Logs record no recognized text, audio content, tickets, or JWTs.

## State machine

```text
                         result: replace voice text
                              ┌──┐
idle ──click──▶ requesting ──started──▶ recording ──click / user input / send──▶ finishing ──completed──▶ idle (final text replaces voice text)
                  │                         │                                   │
                  ├── Escape ───────────────┴───────────────────────────────────┴──▶ idle (delete voice text)
                  └── Failure / switch conversation / composer unavailable ────────────────────────────────▶ idle (keep voice text)
```

- The editor handle is the voice text's sole owner: it records the voice text node and last written content. The voice input hook calls only two operations, "replace voice text" and "end voice text (delete or keep)".

- `requesting`: request microphone permission, request a ticket, establish the connection, wait for `started`. Capture already starts in this stage, with captured audio buffered and sent in order after `started` arrives, avoiding losing the opening words.
- Each recording has an attempt id. Events from old attempts are discarded on arrival, avoiding cross-talk from rapid repeated clicks.
- State is driven only by local operations and server events, with no extra client timeouts. The server has start 5s, idle 15s, and finish 15s timeouts, emitting errors and disconnecting on expiry.
- Only one recognition session is allowed at a time.

## Path

```text
Renderer (packages/ui)                       Window Host (packages/services)           pixcode-server
  getUserMedia → AudioWorklet
  → 16kHz mono PCM16, one chunk per 100ms (3200B)
  start(attemptId, language) ───RPC───▶ POST /api/v1/asr/tickets {mode:"realtime"} ─────▶ (Bearer pixcodejwttoken)
                                         WS /api/v1/asr/realtime?ticket=… ────────────────▶
                                         send start{pcm_s16le,16000,1,language}
  ◀──────── onEvent(started) ──────────── ◀ started
  sendAudio(attemptId, Uint8Array) ─────▶ binary ──────────────────────────────────────────▶
  ◀──────── onEvent(result full text) ───── ◀ result
  finish(attemptId) ────────────────────▶ finish ──────────────────────────────────────────▶
  ◀──────── onEvent(completed) ────────── ◀ completed → close 1000
```

- The WebSocket is established in the Host process. Reason: in production the renderer comes from `file://`, where browsers send an `Origin` the server accepts only from http(s) sources in `allowed_origins`; Node connections send no `Origin`, and the server admits them as native clients.
- Tickets are single-use and valid for 60 seconds. Each recording requests a new one.
- The WebSocket and ticket requests share one Host network transport (`createHostApiNetworkTransport`'s `createWebSocket`): using the settings' HTTP proxy, No Proxy list, and custom CA, routing `ws://` as `http` and `wss://` as `https`; invalid proxy configuration or CA read failure fails directly without direct-connection fallback. Connections reuse the transport's dispatcher and close with its release. `createWebSocket` also returns whether this connection is proxied (`viaProxy`) for failure classification and logs.
- Capture happens in the renderer, passing `Uint8Array` to the Host over RPC. The same RPC channel delivers in call order, so the tail chunk's `sendAudio` always precedes `finish`.
- The UI depends only on the transport interface (start / sendAudio / finish / cancel / onEvent) without WebSocket awareness. Desktop injects the Host implementation; other platforms inject nothing and hide the button.

## Platform requirements

- macOS `Info.plist` declares `NSMicrophoneUsageDescription`.
- macOS entitlements declare `com.apple.security.device.audio-input` (missing it under the hardened runtime captures silence).
- Permission checks, authorization requests, re-authorization, and opening system settings pages all complete in the main process, with the renderer calling through `IPlatformService`'s optional capabilities. See "Failure / Microphone permission" for per-system handling. Opening settings pages allows only the fixed addresses listed here; re-authorization executes only the fixed `/usr/bin/tccutil reset Microphone <current App bundle id>`, with no renderer-supplied parameters.

## Acceptance

E2E: `packages/desktop/test/e2e/ui-shell/composer/composer-voice-input.test.ts`. The microphone uses a Chromium fake device (wdio `--use-fake-device-for-media-stream`), with pixcode-server replaced by `test/e2e/helpers/asr-mock-server.ts` taking over before Electron starts.

| Case  | Coverage                                                                                                                                                                                                                                                                    |
| ----- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| VI-01 | Recognition results write directly into the composer, final text replaces temporary results, no auto-send, ticket and start parameters, PCM byte counts                                                                                                                     |
| VI-02 | Escape during recording cancels, deletes voice text, and the server receives `cancel`                                                                                                                                                                                       |
| VI-06 | User types during recording: recording ends with `finish` sent, final text replaces voice text, user input kept                                                                                                                                                             |
| VI-07 | Click send during recording: sends after the final text writes, with the sent message being the final text                                                                                                                                                                  |
| VI-08 | Switch conversations while awaiting the final result: sending aborts, neither conversation receives the other's content, B's draft is unchanged, and A keeps temporary text                                                                                                 |
| VI-09 | User starts typing before the first result: final text inserts at the recording start, cursor unmoved                                                                                                                                                                       |
| VI-10 | User types before the recording start point before the first result: the start point is invalid, final text appends at the end without splitting existing text, cursor unmoved                                                                                              |
| VI-11 | Add an attachment while awaiting the final result: the attachment sends with the message and does not remain in the composer after sending                                                                                                                                  |
| VI-12 | User appends input after the voice text and presses Escape while awaiting the final result: only the voice text deletes, user input and cursor are kept, and late results do not write back                                                                                 |
| VI-03 | Ticket 429 `rate_limited` hint                                                                                                                                                                                                                                              |
| VI-04 | `completed` empty-text hint                                                                                                                                                                                                                                                 |
| VI-05 | System permission denial shows the guidance popover, "Open System Settings" opens system microphone settings (macOS / Windows), and no ticket is requested                                                                                                                  |
| VI-15 | macOS "Re-authorize": after reset the state becomes not-determined, and allowing in the system prompt closes the popover with an enabled hint                                                                                                                               |
| VI-16 | macOS "Re-authorize": still `denied` after reset, and the popover changes to "PixCode needs to restart"                                                                                                                                                                     |
| VI-17 | With the popover open, the window regains focus and closes the popover when permission is enabled                                                                                                                                                                           |
| VI-13 | Through an HTTP proxy: the ticket succeeds, the proxy drops data frames after the WS handshake and disconnects, a proxy hint shows, and Host logs record `opened` and `viaProxy`                                                                                            |
| VI-14 | Through an HTTP proxy: the server returns 403 at the WS handshake stage, a generic failure hint shows instead of a proxy hint, and Host logs show `opened=false`                                                                                                            |
| VI-18 | Press the shortcut with focus outside the composer: focus moves into the composer and recording starts; pressing again ends recording, writes the final text, and the server receives `finish`                                                                              |
| VI-19 | Shortcut yield: with `CmdOrCtrl+Shift+d` explicitly bound to findInTask, the key only opens in-task find without starting voice input; the settings page shows unassigned                                                                                                   |
| VI-20 | Rebind to `Shift+d`: typing uppercase D in the Composer and find box writes characters normally without starting voice; pressing in non-editable areas starts recording                                                                                                     |
| VI-21 | Press the shortcut during "recognizing": focus stays in another input, state is unchanged, and the server receives no new control commands                                                                                                                                  |
| VI-22 | An approval card appears during recording: recording cancels, temporary text is kept, and the server receives `cancel`; pressing the shortcut while the card shows does not start recording or request a new ticket; after rejection the composer restores with text intact |

The fake device continuously outputs a sine tone; silence, low volume, device disconnects, and signed-out button hiding are not E2E-covered and need manual acceptance.

- Signed-in desktop shows the button; signed-out, Web, and mobile remote control do not.
- Input speech through a fake audio device: recognition results appear directly at the cursor and are replaced with final text at the end, without auto-send.
- Escape during recording: voice text deletes. Typing or clicking send during recording: same as clicking stop, awaiting final-text replacement of the voice text (sending after that when sending). Switching conversations: temporary text is kept and the server receives `cancel`.
- Cmd/Ctrl+Z during recording: the whole voice text undoes in one step.
- Server errors or disconnects before `completed`: return to idle with a hint.
- Silent audio input: hint that no sound was detected. Sound present but empty server text: hint that nothing was recognized.
- macOS / Windows permission denial: the guidance popover's buttons open the corresponding system settings pages. Linux device errors: text hints only.
- Packaged macOS build (manual acceptance required; E2E runs dev builds with mocked system permission APIs): after clicking "Don't Allow" in the system prompt, "Re-authorize" prompts again; allowing enables recording. When the current process still reads `denied` after reset, clicking the button after restarting PixCode prompts.
- Each failure has one Host or UI log record, with no recognized text or credentials in logs.
- Buttons display correctly under both light and dark themes and Chinese and English UIs.
