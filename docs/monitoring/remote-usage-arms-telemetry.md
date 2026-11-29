# Remote Workspace Connection ARMS Custom Event Site

> Status: Achieved, to be tested ARMS Affiliated branch: `fix/add-arms-for-remote` Related norms:[Remote scene usage site V1](./remote-usage-telemetry-v1.md)(Silos) `/report` Channels; This document is its own ARMS Channel Supplement, not replace V1)

## Objectives and product issues

This place is for use in ARMS Aliyun. RUM) Answers two product questions:

1. ** Which desktop devices use remote workspaces** - Query `remote_active_session_count` and `custom.value > 0`Press `device_mid` Go heavy. ARMS It's... `user.name` Fixed as `device_mid`, also directly using user dimensions; Remote kind to split the usage of the visible connection `remote_connect_result`.
2. ** How many remote workspace connections have been opened at the same time per desktop device** \_ `remote_active_session_count` It's... `custom.value` is the current active logic number of remote workspace sessions. Press first. `device_mid` Takes the max in the time range, and calculates the distribution for the device level max.

A caliber engagement:

- Scope: ** By Desktop `ConnectRemote` Remote workspace connection initiated**SSH/WSL/Docker/Server No cell phones. Remote Control's relay, Bridge or replayable attachment is counted as a new remote connection.
- `ConnectRemote` Handler must make this show. Main-local Route Mark as `remoteUsageTelemetryEligible=true`; Other internal calls are default false. Stats, gauge, disconect and periodic Sampling handle only eligible route, with mechanical assurance that the range will not be expanded with the new manager caller.
- The main calibre of the "same remote connection numbers" is ** active logic session**, i.e. the number of remote workspaces that users open simultaneously; It's not physics. TCP/SSH The number of connective pool entries is not the number of remote physical devices.
- User calibre:** only `device_mid`** (with existing ARMS (a) Consistency of events; ARMS SDK Block `user.id`, account number uid cannot be injected into user field. The account level analysis continues to use V1-Silot channels. `user_id`).
- Event range: Visible desktop connection success/failure, active session gauge, break-up and observable length of connection.

## Relationship to V1 silos

|                                     | V1 Silo `/report`                  | This document ARMS                                         |
| ----------------------------------- | ---------------------------------- | ---------------------------------------------------------- |
| Visible desktop connection terminal | `remote_workspace_connect_result`  | `remote_connect_result`(Same trigger point, field overset) |
| Disconnect Event                    | None (V1 shears)                   | `remote_disconnect`                                        |
| Parallel Gauge                      | None (V1 shears)                   | `remote_active_session_count` It's... `custom.value`       |
| Length of connection                | None (V1 shears)                   | `remote_disconnect` It's... `custom.value`                 |
| User ID                             | `user_id`(on login) / `device_mid` | Only `device_mid`                                          |

Connecting events of the two channels** have different names in mind**: avoid confusion between the two sets of fields when searching (profiling, reconciliation, full text search) by events name\*\*. Precedents: silos `message_completion` ↔ ARMS `perf_ui_message_complete`.

`remote_connect_result` Describes the finality of the apparent desktop connection attempt; in the "Whether or not to use a teleworking area" ARMS The main caliber uses uniform gauge to cover both changes in status and periodic samples across the time frame of the query.

## Structure and event flow

```text
 Renderer Main Process Window Host (UtilityProcess)
    |                       |                                                  |
    | ConnectRemote IPC     |                                                  |
    |---------------------->| desktopMainIpcRemote.ts ConnectRemote handler    |
    | |--- createRemoteWorkspaceSession --------------->| Jianlian
    |                       |    (remoteUsageTelemetryEligible=true)           |
    |                       |<-- RemoteWorkspaceConnected ---------------------|
    |                       | handleConnected                                  |
    | | route into map { |
    |                       |     connectedAtMonotonicMs,                       |
    |                       |     connectFinalized=false,                       |
    |                       |     remoteUsageTelemetryEligible=true            |
    |                       |   }                                               |
    |<== ScopedServicePort ==| attachRendererPort                              |
    |-- ready ACK ---------->| confirm                                         |
    |                       |   -> connectFinalized=true                       |
    | | -> read after-state stats |
    | | -> [Quantity①] remote_active_session_count |
    |                       |   -> resolve                                     |
    | | Before IPC returns successfully -> [Connect ①] remote_connect_result |
    | | Before IPC fails and returns -> [Connect ②] remote_connect_result |
    | | failure does not change the active collection and does not send gauge |
    |                       |                                                  |
  ══ Disconnect paths (unify active-set retire, do not allow each path to spell gate by itself) ══════════════════
    |                       | wasActive = eligible && attachable                |
    |                       |             && connectFinalized                   |
    | | -> first mark closed / delete route |
    | | -> read after-state stats |
    | | -> when wasActive [amount②] remote_active_session_count |
    | | -> when wasActive [broken] remote_disconnect |
    |                       |                                                  |
    |                       | connection-closed / disposed / window-closed      |
    | | / host-exit / app-shutdown share the same retire helper |
    |                       |                                                  |
    | | Every 5 minutes and active_session_count > 0 |
    | | -> [Quantity③] periodic gauge |
    | | app shutdown: First stop the periodic timer, then retire all |
    |                       |                                                  |
  All events are dispatchedFinalArmsCustomEvent -> e2eController.record -> armsRum.sendCustom
```

- Remote connection authority is still in Windows Host `windowRemoteConnectionRegistry`. Main's `routesBySessionId` Only keep existing connected requests/session/attachment Routes; This program only produces low frequency from the already established route. session/task/stream/queue/snapshot Business status.
- `remoteUsageTelemetryEligible` Only telemetry range tags in Main memory, not entered `RemoteTarget`, Host descriptor,`workspaceIdentity`, cross-process messages or data sustainability; Default false, only `ConnectRemote` Handler visible open.
- Cell phone. `/remote` Still only attach to the desktop window already exists remote session. bridge attach/detach The reconnection and replayable replay is intact. `routesBySessionId` So don't change the gauge.
- Main Process has finality ARMS custom-event dispatch; No need to turn to Host, CLI, relay or Web bookle add a reporter or protocol field.
- 5 min periodic gage to cover long connections "conforming before query time range without change in status". No historical samples are sent during the system hibernation and continue to be sampled after recovery by the next timer or state change.

## Event Definition

group:`remote_usage`. Public dimension (%1)`event_name` / `app_version` / `arms_env` / `device_mid` / `platform` / `renderer_id` / `metric_value`) by `buildFinalArmsCustomEventPayload` Autoinjection, propertes all `String()` Ditto.

ARMS Custom Table has only one primary measure `custom.value`. The connection results are therefore expressed in this form, and disconect in this way expresses the length of the time, and co-opts the message of the active logic session; You cannot use the string property directly as a numerical measure for the simultaneous distribution.

### `remote_connect_result`

Trigger point: Visible `ConnectRemote` IPC When success or failure is achieved (the same post point as the V1 silo event).

| Fields            | Value                                      | Annotations                        |
| ----------------- | ------------------------------------------ | ---------------------------------- |
| value             | `1`                                        | Visible connection attempt count   |
| `result`          | `success` / `failure`                      | Connection Results                 |
| `remote_kind`     | `ssh` / `wsl` / `docker` / `server`        | Remote Type                        |
| `connect_trigger` | `new` / `reconnect` / `restore`            | Same caliber as V1                 |
| `error_category`  | V1 Seven counts; Successfully empty string | `classifyRemoteUsageError` Outputs |

### `remote_active_session_count`

Trigger point: Non-zero periodic samples per 5 minutes after changes in active route pools.

| Fields                | Value                                                                                                    | Annotations                                                                                           |
| --------------------- | -------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------- |
| value                 | `active_session_count`                                                                                   | ARMS `custom.value` Numerical measures; Number of dynamic logic sessions after change, which can be 0 |
| `sample_reason`       | `state-change` / `periodic`                                                                              | State change or low frequency patches                                                                 |
| `transition`          | `connected` / `connection-closed` / `disposed` / `window-closed` / `host-exit` / `app-shutdown` / `none` | Use periodic `none`                                                                                   |
| `remote_kind`         | Four kind/ empty strings                                                                                 | Status change for route kind; Periodic is empty                                                       |
| `active_target_count` | Number String                                                                                            | De-sensitization remote target effect gravity, diagnostic dimension only, not as a co-indicator       |

State change sample `renderer_id` Use the corresponding root `webContentsId`. telemetry module saves the last valid gauge `rendererId`, periodic sample reuses the value; `active_session_count > 0` But not recently. rendererId Not available on the status machine because each active route first Finalize must produce a change in status sample.

### `remote_disconnect`

Trigger point: When the root exits from the active assembly. Must be read after removing/ tagging from statistical sources after root after-state stats; The same route is reported only once.

| Fields              | Value                                                                             | Annotations                                                                            |
| ------------------- | --------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------- |
| value               | `duration_ms`                                                                     | Observable connection survival time, using single-modular clock margin and clamp 0     |
| `remote_kind`       | Ibid.                                                                             |                                                                                        |
| `disconnect_reason` | `connection-closed` / `disposed` / `window-closed` / `host-exit` / `app-shutdown` | See table below.                                                                       |
| `duration_ms`       | Number String                                                                     | Same as value to facilitate detailed search; Numerical aggregating used `custom.value` |

`disconnect_reason` Semantic:

| Value               | Meaning                                                                                                |
| ------------------- | ------------------------------------------------------------------------------------------------------ |
| `connection-closed` | Anomalous disconnection of the transfer layer (SSH Half-open, network disruption, remote process exit) |
| `disposed`          | User Active Release (off tab, unconnected dialog, Host Active Dispose)                                 |
| `window-closed`     | Close the window and take all connections to the window                                                |
| `host-exit`         | Window Host UtilityProcess crash/exit bottom                                                           |
| `app-shutdown`      | Normal exit or upgrade installation into shutdown barrier                                              |

Long caliber: `connectedAtMonotonicMs` At Main, copy. `RemoteWorkspaceConnected` , Default to use `performance.now()`; BindContext / renderer reload time. App shutdown will normally report best effort; Main's sudden collapse, bill-9, or power outages remain a right-cut sample and do not enter the average length of time.

## Combined with taget caliber

`getRemoteConnectionStats()`(Add to `createRemoteWorkspaceSessionManager`) Statistics only `remoteUsageTelemetryEligible && attachmentState === "attachable" && connectFinalized` route:

- `active_session_count`: Route bar number, which is the number of active logic remote workspace sessions. It is the only main caliber of the number of simultaneous long-range connections; The same remote target opens two workspaces = 2.
- `active_target_count`: The number of strips that are removed by dissensitization, only as diagnostic properties. Key exists only in Main's memory and never reports:
  - ssh → `"ssh:" + buildSshRemoteHostKey(target)`
  - wsl → `"wsl:" + (distro?.trim() || "default") + "\0" + (user?.trim() ?? "")`
  - docker → `"docker:" + container`
  - server → `"server:" + normalizeServerRemoteUrlForComparison(url)`
- server URL Only the security level agreement is the same: `ws:// == http://`,`wss:// == https://`;`ws:// != https://`.
- Manager is a single application, so gage cross-window aggregates; This does not mean that the Host Physical Connection Pool is shared across the window.
- Route target by Host `stripRemoteTargetSecrets` Take off the password. SSH Password auth may appear in Main Key `agent`. And so... `active_target_count` Neither the number of physical devices nor the number of physical transports, not for products KPI.

## State change and non-variables such as calf

All exit paths must be returned to an atomic retirre helper, which cannot be reported directly after separate judgement:

```text
wasActive = route.remoteUsageTelemetryEligible
            && route.attachmentState == attachable
            && route.connectFinalized
    |
    +-> false: Only perform idempotent cleanup, no gauge, no disconnect
    |
    +-> true:
          1. mark closed or deleted from routesBySessionId
          2. Read after-state stats
          3. Send remote_active_session_count
          4. Send remote_disconnect
```

This ensures that:

- `connection-closed` Mark the root as closed, then tab report without repetition.
- Attach's unconfirmed route never entered the active assembly, so it doesn't occur. gauge/disconnect; Contact Remote Catch is responsible for reporting.
- No visible tag for oligible internal route does not enter stats, does not produce gauge/disconnect, do not update periodic gage rendererId.
- Most exit, window close, app shutdown arrives any time and only lets every active route exit once.
- reporter/getStats/sendCustom Unable to roll back route by error or to block connection and cleanup processes.

## Privacy boundaries

Follow V1 Ban List (Prescribed)[remote-usage-telemetry-v1.md](./remote-usage-telemetry-v1.md) Section "Error classification and privacy": no event is allowed to upload `workspacePath` / `workspaceIdentity` / `remoteSessionId` / SSH host, username, port / Docker consainer / WSL distro / Server URL / Original error message or stack.

(a) The reported fields contain only controlled count, aggregate number and length of time; I don't want to leave any of the original remote identities. `active_target_count` . The event only carries a numeric string after aggregation.

## Cuts the border with the known

- `remote_connect_result` (a) Maintaining the syntax of the " Visible Desktop Connection Attempt "; The number of units used is harmonized with the number of units in use.
- default false, only `ConnectRemote` Handler Visible Open; The subsequent addition of a manager caller will not automatically enter the scope of this indicator.
- Renderer reload / bind workspace subject / transformation does not change the route active assembly, does not create a change in status event or reset for a long time.
- Undoing and failure to build a connection does not create disconnect or create, by `remote_connect_result failure` Overwrite.
- Periodic gauge fixed five minutes, targeting the support day/week window; A temporary query of less than five minutes and no change in status may need to be extended forward.
- App shutdown best effort; Main process collapses, severe killings or power cuts cannot be reported as replacements, and the link length indicator must be marked as "observable completed samples".
- This function does not change `continuous` Or mobile `replayable` Link, do not add conversation/session E2E, no update catalog/coverage matrix.

## Example of indicator calculation

| Indicators                                                     | Calculator                                                                                                                                               |
| -------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Use of equipment in remote workspace (days/weeks)              | `remote_active_session_count` and `custom.value > 0`Press `device_mid` Go heavy.                                                                         |
| Number of devices successfully connected by visible connection | `remote_connect_result` and `result=success`Press `device_mid` Go heavy.                                                                                 |
| Number of devices used for each visible type of connection     | Idem `remote_kind` Group                                                                                                                                 |
| Each device connects a few peaks at the same time              | Yeah. `remote_active_session_count` Press first. `device_mid` Aggregation `max(custom.value)`                                                            |
| Connecting a few peak distributions simultaneously             | Max for previous step P50/P90/max; Disable direct histogram of all event lines                                                                           |
| Observable average duration of connection                      | `remote_disconnect` It's... `custom.value`; The panel indicates a right-deleted sample that does not include the sudden termination of the main process. |
| Transfer abnormally disconnected.                              | `disconnect_reason=connection-closed` / All `remote_disconnect`                                                                                          |

## Implementation plans

### Status Ownership and Change Documents

| Status / Fact                                         | Owner                                                              | Documentation                                                       |
| ----------------------------------------------------- | ------------------------------------------------------------------ | ------------------------------------------------------------------- |
| ARMS Payload / configure / periodic gage / report     | New module (reuse) `desktopArmsCustomEvent.ts` Final distribution) | (new)`packages/desktop/src/main/desktopRemoteUsageArmsTelemetry.ts` |
| Visible connection terminal                           | ConnectRemote IPC handler                                          | `packages/desktop/src/main/desktopMainIpcRemote.ts`                 |
| route Life Cycle / atomic retir / Combined Statistics | RemoteWorkspaceSessionManager                                      | `packages/desktop/src/main/desktopRemoteSessions.ts`                |
| Fit with shutdown of shutdown timer                   | Main entrance                                                      | `packages/desktop/src/main/index.ts`                                |

#### 1. (new)`desktopRemoteUsageArmsTelemetry.ts`

- Constant: `REMOTE_USAGE_ARMS_GROUP = "remote_usage"` Three events name, `REMOTE_USAGE_GAUGE_INTERVAL_MS = 300_000`.
- Type: `RemoteDisconnectReason`,`RemoteGaugeTransition`,`RemoteConnectionStats { activeSessionCount; activeTargetCount }`.
- Pure bilder:
  - `buildRemoteConnectResultArmsPayload(params)`
  - `buildRemoteActiveSessionCountArmsPayload(params, stats)`,`value = stats.activeSessionCount`
  - `buildRemoteDisconnectArmsPayload(params)`,`value = durationMs`
- `configureRemoteUsageArmsTelemetry({ armsCustomContext, getRemoteConnectionStats, sendCustom, e2eController?, logger, setInterval?, clearInterval? })`: individual cases at the modular level; Start 5 minutes timer, only count > 0 and is recent rendererId , and then send a periodic gauge.
- `reportRemoteConnectResultToArms` / `reportRemoteConnectionStateChangedToArms` / `reportRemoteDisconnectToArms`\_Other Organiser no-op; Internal try/catch Never throw away; Uniform `dispatchFinalArmsCustomEvent` Landing.
- `stopRemoteUsageArmsPeriodicSampling()`: stop only timer, empty reporter configuration; App shutdown can still send final gauge/disconnect.
- `resetRemoteUsageArmsTelemetryForTest()`: Stop timer and clear the module status.
- Re-use Shared `RemoteUsageRemoteKind` / `RemoteWorkspaceConnectTrigger` / `RemoteUsageErrorCategory` / `RemoteUsageResult`, does not add protocols or shared runtime scheme.

#### 2. `desktopRemoteSessions.ts`(canonical gauge + disconnect + stats)

- `PendingConnect` and `RemoteAttachmentRoute` Increase `remoteUsageTelemetryEligible: boolean`; And, uh, route, plus `connectedAtMonotonicMs: number`,`connectFinalized: boolean`. Place the root level, avoid bindContext Missing when replacing description.
- `createRemoteWorkspaceSession` Add a fifth Main-local Lifecycle Arguments `{ remoteUsageTelemetryEligible?: boolean }`, default false; This parameter is written only pending/route, do not forward to Host.
- Options Add Optional `reportRemoteConnectionStateChanged`,`reportRemoteDisconnect`,`monotonicNowMs`(test injection, default) `performance.now`). Just do it. type-only Import, avoid runningtime ring dependence.
- `confirmRendererAttachmentReady` Setup before first condition `connectFinalized = true`; Only eligible route and then report `transition=connected` It's... after-state gauge.bind/reattach I'm ready. ACK Do not repeat Finalize.
- New Uniform `retireActiveRoute(route, transition, mutate)`: Press first `eligible && attachable && connectFinalized` Capture `wasActive` Implementation mark/delete, reread the stats; Only `wasActive` It is reported in turn by gauge and disconect.
- `handleClosed` / `disposeRemoteWorkspaceSession` / `disposeRemoteWorkspaceSessionsForWindow` / `child.once("exit")` / `disposeAllAndWaitForAppShutdown` Revert all retirre helper.
- App shutdown `app-shutdown`- No, no, no, no. It can't be as direct as it is now. `routesBySessionId.clear()`.
- Return object add `getRemoteConnectionStats()`.

#### 3. `desktopMainIpcRemote.ts`(Focus connection result + configure)

- Options Add Preselection `getRemoteConnectionStats: () => RemoteConnectionStats`.
- `createRemoteWorkspaceSession` Append Signature Main-local (a) Lifecycle parameters; `ConnectRemote` Visible on call `{ remoteUsageTelemetryEligible: true }`.
- `finalArmsCustomEventE2E` Call after Create `configureRemoteUsageArmsTelemetry`; A register is created earlier than the window, and the connection event cannot be earlier than configure.
- `ConnectRemote` One call before success/failure to return `reportRemoteConnectResultToArms`. The event is no longer carried and distributed; And it's only coming from canonical gauge.
- Reporter retain outer layer try/catch, to ensure that any burial anomaly does not change a successful connection to a failure.

#### 4. `index.ts`(Separate assembly and exit order)

- Manager options inject `reportRemoteConnectionStateChangedToArms` and `reportRemoteDisconnectToArms`.
- `registerRemoteIpcHandlers` Injection `getRemoteConnectionStats`.
- `prepareAppQuit` Calling `remoteSessionManager.disposeAllAndWaitForAppShutdown` Synchronise execution before `stopRemoteUsageArmsPeriodicSampling()`; Manager to send later `app-shutdown` gauge/disconnect, ARMS SDK Using the existing Host shutdown barrier window best effort flush, the actual arrival rate must be accepted by testing the environment.

#### Document indexing

- `docs/monitoring/README.md` The product-specific section is accompanied by an index to this document.
- `docs/monitoring/business-monitoring.md` Quote V1 to add and send/time to this document.
- `docs/monitoring/remote-usage-telemetry-v1.md`"Clipping of this period" to add: Logical session and number of rounds linked to detectable time by ARMS Passage.
- Not registered `performance-telemetry-catalog.md`: The file is a performance event dictionary, which is the type of file that is used as a group `plan_usage` / `send_funnel` None to enter.

### Test plan (written test before realization)

**A (new)`packages/desktop/test/desktopRemoteUsageArmsTelemetry.test.ts`**

- Three fieldsets for the builder `custom.value`: connect=1, gauge=active session, disconnect=duration.
- default `errorCategory -> unknown`; Propertes does not contain anything target/path/session identity.
- No configure. Configure later true `createFinalArmsCustomEventE2EController` It's the public dimension and the suppress.
- - Make timer: count = 0 periodic; (a) Count > 0, which is sent every five minutes; Use Recent rendererId; stop/reset Not after that.
- getStats / sendCustom Swallows when throwing wrong `logger.warn`; Each case reset is isolated.

**B (extension)`packages/desktop/test/desktopRemoteSessions.test.ts`**

- Stats: The same of two eligibles SSH (a) target logical session - > session =2 / target = 1; Four kind mixed to heavy.
- Server Normalization: `ws:// == http://`,`wss:// == https://`,`ws:// != https://`.
- Attach does not recognize non-inclusion; First time, ready, after. `connected` gauge; bind/reattach Ready not to repeat.
- No internal connection without lifecycle parameters or visible eligible = false successfully entered stats, no Gauge; After disconnect/app No incidents occurred either.
- connection-closed Report once; # Closed and dispossessed without repeating. #
- Discover / window close / host exit produces corresponding translation + disconect and asserts that each and every time gauge is after-state.
- App shutdown article by article `app-shutdown`, the last gauge value = 0; Attach didn't confirm route didn't report.
- Callback without interruption route clean-up; The precise value is obtained using an injection single-temperature clock.

**C (extension)`packages/desktop/test/desktopMainIpcRemoteTelemetry.test.ts`**

- Configure called and passed `getRemoteConnectionStats` / E2E controller / sendCustom.
- Parameters for visible connection success/failure with four remote kind; The assertion. `createRemoteWorkspaceSession` Copy that. `remoteUsageTelemetryEligible=true`; connect-result Do not carry and send fields anymore.
- ARMS Reporter discards unrewritten `{ success: true }` returns the value.

**D (return)**

- `packages/desktop/test/e2eProcessCleanup.test.ts`: Overwrite index.ts Shutdown barrier assembly.
- Existing single-scale return of remote session / window lifetime.
- This function does not modify condition, V4 fire or replayable/continuous Boundary, no new conversion E2E case.

### It has to be done. ARMS Receiving and Inspection

E2E Bridge. `sendCustom` Previous payload, only proof that the client's assembly is correct, not proof SDK flush, ARMS Library and search calibration. The following test environment acceptances are therefore a pre-issuance condition, not an optional smoke:

1. Open E2E Bridge, double-door. Connect two. WSL/Docker Remote workspace, disconnect one to confirm the local final payload sequence to `1 -> 2 -> 1`.
2. Keeps at least one connection past five minutes to confirm the directory.
3. Quit App, confirm. `app-shutdown` Disconnect with the final gauge 0 in ARMS test environment is searchable.
4. Yes. ARMS Custodian posts verify: `custom.value` Yes, number, `user.name` and `device_mid` Aligning, equipment level `max(custom.value)` and Phase II P50/P90 The results of the query were in line with expectations.
5. Verify that nothing is allowed to upload. target/path/identity/error Original.

If the current developer lacks real WSL/Docker/SSH Environment, submission of statements must include unfinished items and cannot ARMS The data calibre is marked as accepted.

### Order of implementation and certification

1. This spec document and the second review.
2. Test A - > Achieved `desktopRemoteUsageArmsTelemetry.ts` - Green.
3. Test B-> Changes `desktopRemoteSessions.ts` - Green.
4. Test C-> Changes `desktopMainIpcRemote.ts` and `index.ts` - Green.
5. Updates the three document indexes.
6. Test environment completed ARMS Accept, accept and record the search calibration.
7. Commits to the Convention Committee.

Validation command (store root directory):

```bash
pnpm typecheck
pnpm lint
pnpm exec vitest run \
  packages/desktop/test/desktopRemoteUsageArmsTelemetry.test.ts \
  packages/desktop/test/desktopRemoteSessions.test.ts \
  packages/desktop/test/desktopMainIpcRemoteTelemetry.test.ts \
  packages/desktop/test/e2eProcessCleanup.test.ts
```
