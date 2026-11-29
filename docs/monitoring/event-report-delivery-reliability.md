# `/event/report` Desktop delivery reliability

> Status: First phase of achievement of norms. Objective: To maximize the alignment of business events generated with operational data without blocking operations or introducing a durable outbox.

## Scope

Change first issue only to CDD Desktop Main `TelemetryCore` It's... `/api/v1/event/report` Delivery strategy. Renderer Call Point, `IPlatformService`, IPC Schema, event Payload, ARMS, CLI OTLP Telemetry and Web/mobile `web-remote-replayable` It remains unchanged.

Business results, toast, navigation, login/posting and task execution are not subject to waiting for telemetry. Crashes, killings, power outages, prolonged offlines, non-generation of event sources, and durable redevelopment are not within the scope of the first phase.

## Delivery contract

### Heading of request (2026-09-16)

App only `/api/v1/event/report` Reuse `buildPixCodeSourceHeadersFromContext` Full public head: User-Agent, HTTP-Referer, X-Title, X-PixCode-App-Version, X-Platform, X-Release-Channel, X-Client-Language, X-Client-Timezone, X-Os-Category, X-Os-Version, X-Device-Mid. Language, time zone and equipment ID are consistent with the context of the event; The environmental source is the current endpoint, version/platform takes the App context. The missing or illicit value follows the subuniting rule of the public function.

The certificate service is still the only person who has a registered identity; Main Injecting Reading Only, Send (including retesting) Read from the current active account `pixcodejwttoken`. Account corresponds to event user_id and token non-timed `Authorization: Bearer <PixCode JWT>`, anonymously, exited, switched to another account, and failed to read on the certificate. Open token / API Key Replace, Cache Ban JWT I'll be right back. JWT Writes events or logs. Read and review the activity accounts and user_id and discard the results of the cross-account deviation.

Reporting requests to disable automatic re-direction and to avoid the service 3xx forwarding of the carrying identity/equipment header to another address; Failures continue to be retraced without expanding destinations.

```text
event context + persistent deviceMid → public parameters (no additional disk reads)
Each attempt → Credentials service reads and checks the current account → Optional Bearer JWT → HTTP POST
```

The incentive page requests do not inject these heads, and the Website report is outside the scope of this change. Bridge Login/Themes/Language Synchronization, Desktop Continuous and Cellular Replayable Boundary remains unchanged.

Receiving and Inspection: Full public head is consistent with payload; Login/faceless, exit and account number cut, token rotation, re-reading with retesting, reading abnormally anonymous downgrading; This Electron Watch App reports the header, while the incentive page initial/upload request is no longer injected into the app head and Bridge is available.

Validation records: 2026-09-16 related single-scale 9 documents 65 were adopted; This is it. macOS Electron official Rewards returns `desktop-e2e-20260916-043702-139` 3/3 pass, runner exit 0. Segregation HTTP Fixture observation login/ exit report App, affirming all public headers and alternative Bearer formats (no output) JWT); The page is the first/renewed app header, Bridge Darkness/Language and Menu process is maintained. Root typecheck, desktop typecheck: e2e, lint (47 already warnings / 0 errors), achecture check passed. Unused Docker; Could not close temporary folder:%s Windows/Linux Real or production deployments.

A logical event only constructs an endpoint, complete request and `event_id`, all attempt duplicates the same value:

```text
logical event (stable event_id + body)
  -> attempt 1
       +-- 2xx ----------------------> delivered
       +-- network/timeout/408/5xx --> wait 300ms -> attempt 2
       +-- 429 ----------------------> wait 1s ----> attempt 2
       `-- other 4xx ----------------> failed
```

- Five seconds per request timeout; Send it up to two times.
- 2xx is considered a service-end successful receiver and does not parse resonse body business code.
- After the second failure, `TelemetryCore` Maintain reject semantics; There is UI helper that continues to swallow failure and business does not roll back.
- `TelemetryCore` Recording of a final dissensitization warn containing only event names, events IDs, number of attempts, status classification and time-consuming; Attempt level details are used only in debug.
- Service press `event_id` (b) Heavy weight; The acceptance requirement is zero after heavy work and the original request allows the same. `event_id`.

## Exit

`TelemetryCore` Tracks a logical report within the Main process that has not been settled. When they quit normally, `flushPendingReports({ timeoutMs: 2000 })` Enter in parallel with Host, Cron and Window Settings `prepareAppQuit` Barrier.

flush added during continuous waiting in deadline in-flight; The collection is empty and returns early. Only the remaining quantities are recorded after expiry, no cancellations, no changes to the exit result, and no indefinite extensions of withdrawals.

## Performance boundary

- Normal 2xx path is still only requested once; The public head does not add new disks, IO, Authorization, which is read and reviewed by walk through the existing documented services.
- Re-testing takes place only when the restoration fails, with an additional request at most.
- Five seconds of timeout replaces infinity, leaving the memory and connectivity of the failed scenes in the margin.
- Quits in parallel for a maximum of 2 seconds without scaling up the existing exit budget.

## Validation and acceptance

The module test covers the success of a network error, 408/429/5/xx, permanent 4xx, request abort, stabilize request/event ID, final alarm, dynamic drain and drain timeout. Desktop exits test validation test test test test test totemetry flush has entered the existing barrier in parallel.

The only statistics that come online include a fixated version of the Desktop client, observing three full natural days on a continuous basis. To create a successful top-down `off_peak_task_id` is the denominator and is attributed to the number of deweight tasks that successfully match the telemetry, which are attributed to the date of the creation of the business assignment. The goal is to increase from approximately 87.6 per cent to at least 95 per cent and to an absolute increase of not less than 5 percentage points.

If the target is not met, the outbox, start-up recovery and long-term offline re-entry will be designed separately.
