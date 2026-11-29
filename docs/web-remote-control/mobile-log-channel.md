# Cellular Log Channel (Phone)mobile-log / mobile-log-pull)

Remote control scene, cell phone, App KMP) The log is transmitted to the desktop via a paired relay connection for the sorting of questions. There are two types of capabilities:

- ** Real-time upload**: mobile phone push `mobile-log` Frame, desktop drops the file by device and session.
- ** As required**: desktop hair `mobile-log-pull-request` I'm gonna have to press the cursor and go back. `mobile-log-pull-response`, the desktop is exported as one JSONL Documentation.

All submissions are normal remote control app payload()`pixcode_type` Distinguishing), follow the existing relay encryption channel, without adding a connection. Schema is defined in `packages/shared/src/web-remote-relay/mobileLog.ts`, the desktop will be used when received `parseWebRemoteControlAppPayload` Check, illegal papers are dropped directly. schema is not stract: the extra fields will be ignored and the new version of the mobile phone will be easily expanded.

## Public structure

`MobileLogEntry`(Push frames and pull fractions together):

| Fields    | Type                                     | Annotations                                                                                                   |
| --------- | ---------------------------------------- | ------------------------------------------------------------------------------------------------------------- |
| `ts`      | int > 0                                  | Cell phone side incident time, epoch ms                                                                       |
| `level`   | `"debug" \| "info" \| "warn" \| "error"` | Other value whole frame rejected                                                                              |
| `name`    | string 200, options                      | Structure Event Name                                                                                          |
| `tag`     | string hundred, optional                 | Module / Tag                                                                                                  |
| `message` | string zirconium 4000, optional          | Text, cut the side of the phone first. ** Cell phones have to be allergic ** (token, cell phone number, etc.) |

## Upload in real time: `mobile-log`(cell phone beeping desktop)

```json
{
  "pixcode_type": "mobile-log",
  "device": {
    "id": "install-uuid",
    "name": "Pixel 8",
    "platform": "android",
    "appVersion": "1.2.0"
  },
  "sessionId": "app-launch-uuid",
  "events": [{ "ts": 1761184800000, "level": "info", "tag": "rc", "message": "paired" }]
}
```

- `events` 1.100 per frame. Cell phone saves itself (recommendation 1s or 50 triggers once) and the desktop does not return the back.
- `device.id`(1.128) serve as a catalogue name for equipment; When non-time matching `mobile-view-state` The name of the device and the platform.
- `sessionId`(1.1.28) indicates an App start-up. (a) Writing the same set of documents at the same session; Use remote control session without time on the desktop sid.
- Discards the new frame when the desktop writing disc is in line with more than 500 frames, and only remembers once.

### Crash Location

```
~/.pixcode/v2/logs/mobile/<equipment>/<YYYY-MM-DD>_<session>.jsonl
                                 <YYYY-MM-DD>_<session>.1.jsonl # Rolling sharding
```

- Secure file name for devices and session names: only keep `[A-Za-z0-9._-]`, maximum 64 characters.
- The first line of each new document is header: `{"kind":"mobile-log-file","openedAt",...,"device","mobileSessionId","desktopSession","windowId"}`. And then each line: `{"time":ISO,"ts","level","tag","name","message"}`.
- Single file 4 MiB scrolls behind. Click mtime to delete the oldest file when the single device directory exceeds 32 MiB. More than 14 days for files to be cleaned when they are first written in the process.
- The directories on `logs/` And so Help

## As required.

### Request `mobile-log-pull-request`(desktop grunting mobile phone)

```json
{
  "pixcode_type": "mobile-log-pull-request",
  "requestId": "mobile-log-pull-<uuid>",
  "sinceTs": 1761098400000,
  "untilTs": 1761184800000,
  "minLevel": "info",
  "keyword": "relay",
  "maxEntries": 200000,
  "cursor": "opaque",
  "acceptEncodings": ["gzip"]
}
```

| Fields                | Annotations                                                                                               |
| --------------------- | --------------------------------------------------------------------------------------------------------- |
| `requestId`           | 1.128, all fractions collected at the same time shared                                                    |
| `sinceTs` / `untilTs` | Event time interval, option                                                                               |
| `minLevel`            | level lower limit debug <info < warn < error, optional                                                    |
| `keyword`             | ♪ 200, yeah ♪ name/tag/message Substring matching for case insensitive, optional                          |
| `maxEntries`          | 1..1,000,000. Keep the latest entry when exceeding and mark in the response `truncated`                   |
| `cursor`              | ≤ 256.(a) The first film is not available; When you're doing it, you bring back the last piece. `cursor`  |
| `acceptEncodings`     | Compressive formats that the desktop can solve, currently only `gzip`. Cell phones can be ignored. Reply. |

The default requests for the desktop menu are: the latest 24 hours, all levels, `maxEntries=200000`.

### Success Part `mobile-log-pull-response`(cell phone beeping desktop)

Public field:

| Fields          | Annotations                                               |
| --------------- | --------------------------------------------------------- |
| `requestId`     | Consistency with request                                  |
| `success`       | `true`                                                    |
| `totalMatched`  | Total number of matches after filtering, before cut       |
| `returnedCount` | Cumulative number of returns, including this film         |
| `hasMore`       | Is there another one?                                     |
| `cursor`        | `hasMore=true` It's always the same, 256.                 |
| `truncated`     | Optional. The result is... `maxEntries` Interrupt as true |
| `sources`       | 8 each 64, for example `["memory-ring","log-files"]`      |

Part by one:

- ** Expressly**: `"entries": MobileLogEntry[]`, maximum of 100.
- **gzip**:`"encoding": "gzip"`,`"data"`,`"entryCount"`.
  - `data` is base64(gzip()UTF-8 JSON Array `MobileLogEntry[]`) with a maximum of 700,000 characters.
  - `entryCount` is the number of bars ( 2000) that are depressed, and the desktop will verify.
  - Maximum 8 MiB after depression.
  - Only requests. `acceptEncodings` It's in there. `gzip` , and then you can use it.

The single relay physical frame ceiling is 1 MiB. The gzip fraction is limited to 700k on base64, leaving a margin for the shell.

### Failed answer

```json
{
  "pixcode_type": "mobile-log-pull-response",
  "requestId": "…",
  "success": false,
  "reason": "busy",
  "error": "…"
}
```

`reason` ≤ 64,`error` ≤ 2000.`reason` Yes. `unsupported-action` , and the other values are used to send the "phone-end back error".

### Time series and back pressure

1. The desktop sends a request (without Cursor) to start a single 30s timeout.
2. Cell phone back one. Desktop decoded, written to file,** only after writing** sent a request (same requestId Take it back to Cursor.
3. `hasMore=false` End of period. End-line document writing `{"kind":"mobile-log-pull-summary","entryCount","totalMatched","shardCount",...}`.

Defence measures:

- Only one can be pulled from the same connection. It's not like it's a good idea, but it's not a good idea.
- Take up to 5,000 pieces a single time, to the upper limit by cut.
- Same as received during previous desktop processing requestId Answers are treated as duplicates and are simply discarded. The fractions that were late after the hour or cancellation were also discarded.
- When a remote connection is stopped or an error is made, the pull-in in transit immediately fails.

### Compatibility and demotion

Cell phones do not support extraction from high to low, according to priority:

1. Come back. `app-error`:`{"pixcode_type":"app-error","requestId":"<Requested requestId>","reason":"unsupported-action","error":"…"}`.** Recommended** The desktop will immediately indicate that the "phone end version does not support the log typography"
2. Come back. `success:false`, and with `reason:"unsupported-action"` I see.
3. Not at all (old version ignores unknown message): Press the timeout hint after 30s on desktop.

## Desktop Entry and Export

- Remote control panel: When a cell phone is connected, a "Pilot Log" button is on the connection card (device line) and the desktop command is taken `DesktopCommandIds.PullMobileLogs`.2026-10-28 This is the only user portal, the Help menu (macOS Native menu bar, Windows/Linux The same name item in the Workspace Help button has been removed.
- Target connection: Prioritize the remote-controlled connection to which the current window has been paired, followed by any matching window. There is no description of the match-on-line bullet box.
- Export file: `~/.pixcode/export-log/mobile-logs-<equipment>-<YYYYMMDD-HHmmss>.jsonl`. The finish box gives the file path and the real-time log directory to " open the folder where you are ".
- The document was created only when the first valid piece of data was received (or successfully concluded) and was opened on an exclusive basis and did not in any way cover existing documents.
- (a) When the stopover fails: the entry has been entered, the part of the document is kept and is indicated in the bullet box; None of them was written, and the document was deleted.

### Desktop Log

Pull a single hit. `[web-remote-control]` Prefix, keyword `pixcode_rc_log_pull`:

- `[web-remote-control] pixcode_rc_log_pull_start`: Start pulling, tape `window`,`since_ts`,`until_ts`,`max_entries`.
- `[web-remote-control] pixcode_rc_log_pull_result`: End, succeed in info, fail in warn. Fields:`request_id`(when successful)`outcome`(`ok` / `error`),`error_code`,`error_msg`,`duration_ms`,`bytes`(Bytes of documents written with header and file), `entries`,`shards`,`compressed_shards`,`truncated`,`file`(File name only).

## Code Position

| Contents               | Documentation                                                                          |
| ---------------------- | -------------------------------------------------------------------------------------- |
| schema / upper limit   | `packages/shared/src/web-remote-relay/mobileLog.ts`                                    |
| Drop Disk in Real Time | `packages/desktop/src/main/web-remote-relay/mobileLogSink.ts`                          |
| Draw Organization      | `packages/desktop/src/main/web-remote-relay/mobileLogPull.ts`                          |
| Export and Bullets     | `packages/desktop/src/main/web-remote-relay/mobileLogPullExport.ts`                    |
| Route access           | `packages/desktop/src/main/webRemoteControlManager.ts`:`routePayload`,`pullMobileLogs` |
| Panel entrance         | `packages/ui/src/web-remote-control/WebRemoteControlDialog.tsx`                        |
