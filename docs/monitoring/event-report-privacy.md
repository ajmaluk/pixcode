# `/event/report` Login address to the wrong body privacy border

## Objectives and trade-offs (2026-09-18)

The old realization will be complete, Oouth authorizeUrl Writing `app_login_ck.login_url` and allows for arbitrary events `error_msg` Original in HTTP body; Automation local positives will miss the value and unknown format key after Bearer. User confirms the first priority privacy: not encrypted uploading the original error, and not relying on regular guesses of which clips are secret.

- Reservations `login_url` field name, send only HTTP(S) URL lowercase hostname, remove userinfo, port, path, query and fragment. Invalid or non-existent HTTP(S) URL returns empty strings; Has standardized hostname to duplicate.
- **All events** `event_extra_detail.error_msg`: Non-empty string unified as `[redacted]`; Empty string is empty and the missing field is not added. Including current conversation/automation I am not sure if I am going to be able to do this.
- The dialogue event is maintained. `error_type`; Autocreate failed to fix `error_code`: `limit` / `timeout` / `network` / `auth` / `validation` / `unknown`, success is empty. Locally identify known error codes/modes in this order; Unknown or missing text to `unknown`, provide only coarse-particle attribution, do not retransmit content, and do not commit to restore the full diagnostic capability of the original language. The status, time-consuming and associated ID remains unchanged.
- `agent_step.error_code`(2026-11-17): The local white list of the failure code for the tool CLI The error number is equal to CoreErrorType lowercase value/ `h<number>` / `other` / `unknown`, before going online, then using the same white list; \_Other Organiser
- `workflow_run_result`(2026-11-18): only white list values, sub-agents and IDs of run-end and cause of cessation; run-settled fact `errorMessage` Don't go into events.
- Processes only for copies of telemetry without changing the address of the OAuth browser, login state, tool results or business error display.
- UI uses the same pure function as Core before reporting; function equals, does not modify the caller object. agent_step/message_completion Debugs the payload to record only washed copies and replace them with debugs.
- Authentication request header Autoration is still used for normal authentication, not removed or copied JSON; It's different from the deletion of the wrong text.

## Linkage and compatibility

```text
OAuth original URL -> browser (original value)
           `-> login_url hostname -> UI sanitize -> IPC -> Core sanitize -> POST
Other UI events -> error_msg [redacted] -> same link
Host/Main event ----------------------------------> Core sanitize -> POST
```

Sharing to achieve non-dependent Node, file system or platform API. Windows/macOS/Linux ..the path, whatever. URL, Authorization, Keys (with multiple lines) PEM) is removed with the non-empty error body as a whole. Desktop continuous and cell phone web-remote-replayable Subscriptions, queues, resumptions, attributions; The mobile phone is still only transmitted to existing status session_create. Themes, languages and UIs interact without change. Scope for the current period `/event/report` It's... login_url/error_msg; Do Not Expand ARMS, OTLP, compaction.reason, text of the template, `event_text` or other business fields. Existing service-end historical data do not allow for client repair removal.

## Receiving and Inspection

Start with the old code and start with the new example to confirm failure, then verify: login complete URL Only for openExternal; UI reporter/Neither the debugging log nor the final request for a direct call to Core was in error; (b) Empty/miss/repeated semantic stabilization; The same is true for future unknown events. (a) The object remains the same; Network retrying cleanup body and event_id; Normalization header maintained; It's under control. HTTP The receiver verifies that the body actually received does not contain synthetic sensitive marks. Run related single measurements, pnpm typecheck, pnpm lint; Uncovered Real Electron/Cell phone/cross-OS live record in submission of statement.

## Validation records

- Add a new regression to run first on the old realization: 33 failed, covering the original URL, original error body, log and final HTTP body.
- 15 relevant test files, 202 passed with real machine HTTP Receiver, retest body, normal memory, header, OAuth original address, father/son agent, workflow, automation, cell phone session_create boundary.
- macOS + Node 24.14.0 Implementation; There is no real account number, a production network report or a genuine user privacy sample.
- Windows/Linux Path overwrite as input example, unrun Windows/Linux Live, real Electron login or mobile browser E2E.
- architecture: check Adopted; shared/ui/services It's the current strategy. legacy/unmanaged module, prove all running borders by means that do not equal automatically. Share cleaning is nothing. I/O , do not change business status owner.

Full `pnpm typecheck`,`pnpm lint`(55 warnings, 0 errors, oxfmt check and `git diff --check` Pass.

## Field Tables and Reports Migration

- [Operation Monitor](business-monitoring.md): Use `error_type` Convergence failed, no more presses `error_msg` Original grouping or search.
- [Automation message telemetry field table](automation-message-telemetry.md): The same error text in the private semantic.
- [Performance Telemetry](performance-telemetry-catalog.md): Here's the limit. `/event/report` fields, do not extend ARMS/OTLP.
- [Timed Task Management Report](../ui/scheduled-tasks-main-view.md):`automation_create_result` Original `error_code` (a) Constant air; This is a complete classification, and the field is used for the report. Classification coverage needs to be seen separately `unknown` Proportion, unknown classification cannot be considered successful.

Rehabilitation review CR-01/CR-02\_: Synchronize the above existing specs and then verify classification and privacy with actual reporter failure/success; The failure of a lack of false information must also be sent. `unknown`, the error classification cannot be carried with success.
