# PixCode Data Directory Occupancy ARMS Report.

## Conclusions

Desktop collects and reports locally at most every 24 hours per device PixCode Data Root Directory `getPixCodeDataRootDir()` bytes of the logical bytes. Collect priority waiting systems for free, PixCode No running task and low interference window in the backstage; The actual directory is executed through the Worker line, which is only for movement and final ARMS `sendCustom`.

Old `perf_resource_disk_space` Statistics are Electron. `userData` Not equal to the user's installation directory. PixCode Data Catalogue. Use this function as a standalone event `perf_resource_pixcode_data_size`(b) Avoiding mixing of old and new calibres; The new version will no longer send old events from the General Resource window.

```text
app/ARMS ready
      |
      v
read persisted state ---- failed ----> fail closed, retry state read after 6h
      |
      +-- missing -------------------> first startup schedule
      |
      +-- recent success/reservation -> wait until 24h due time + device jitter
      |
     due / no history
      v
wait 2..10min startup jitter / poll every 5min
      |
      +-- system idle >= 5min
      +-- no Agent task running
      +-- app is background
      |
      v
Worker scans getPixCodeDataRootDir()
      |
      +-- activity resumes before 6h fallback --> abort, retry after 30min
      +-- scan failure ------------------------> retry after 6h
      +-- complete / partial -----------------> persist report reservation
                                                   |
                                                   +-- persist failure --> do not send
                                                   |
                                                   v
                                             main sendCustom
                                                   |
                                                   v
                                         confirm lastReportedAt
```

Waiting for the low interference window to reach 6 hours to only ease the system input of free and backstage requirements, which is still prohibited from PixCode Run the task and deliver it. This avoids the permanent absence of the equipment that has been active, without competing with models, commands, automating disks.

## Indicator compacts

Event: `perf_resource_pixcode_data_size`,`group=resource`.

| Fields                | caliber                                                            |
| --------------------- | ------------------------------------------------------------------ |
| `value`               | This time we're counting. `pixcode_data_bytes`                     |
| `metric_kind`         | Fixed `pixcode_data_bytes`                                         |
| `pixcode_data_bytes`  | Normal `stat.size` The sum of the two.                             |
| `scan_status`         | `complete` / `partial`                                             |
| `partial_reason`      | `time_limit` / `file_limit` / `io_error`; Do not pass on the whole |
| `scan_duration_ms`    | Worker scan wall clocks are time-consuming                         |
| `files_scanned`       | Number of normal files included                                    |
| `directories_scanned` | Number of directories successfully opened                          |
| `scan_error_count`    | Invalid, disappeared file or other partial IO errors               |
| `data_root_kind`      | `default` / `custom`                                               |
| `schema_version`      | Fixed `1`                                                          |

Public dimensions continue to be written by Desktop Main `device_mid`,`platform`,`app_version`,`arms_env`, `event_name` and `metric_value`. Bans the reporting of absolute data root paths, files/directories, user names, project paths, workspace/session/task id, remote target or evidence.

`pixcode_data_bytes` is a logical file size across a platform, not a file system. Symbolic link does not follow, avoids looping and goes beyond the root of data. The catalogue may still change during the scan, resulting in low frequency approximation of snapshots and no commitment to consistency of file system services.

## Schedule and Status

- Write atoms before sending `reportReservedAt` As a restricted flow; Reservation does not send when writing failed. Remove supply after sending successfully and write to actual `lastReportedAt`; Sending failed returns to the state and retrys after six hours. If the process exits between service and sending, then you start the process conservatively by sending it, prefer to have one less sample and not repeat it.
- It is only when the status document is clearly non-existent that it is considered historical. If status reading, parsing or format verification fails, must fail-closed, does not start scanning or reporting and rereads the status after 6 hours; Do not enter the initial startup schedule until the retest is successful. State read a single timer for retrying sscheduler, which cannot be cumulatively repeated.
- I am not sure if I have any history. ARMS Later, ready was delayed by 2-10 minutes to stabilize hash by device.
- When there is an historical state, press at the end of 24 hours `device_mid + due bucket` 0-60 minutes calculated to stabilize jitter; Starts the recovery by calculating the actual expiry point containing the jitter, which cannot be changed after the base has expired 24 hours. All equipment cannot be fixed at the same hour.
- Check every 5 minutes when the period expires but the conditions for low interference are not met.
- After six hours of low interference, just... PixCode No running tasks can be collected.
- Worker is terminated during the scan when the low interference condition lapses and retrys after 30 minutes; 6 hours fallback scan only new PixCode Terminating at the beginning of the mission. Worker returns and post-writing must synchronise the review of competition, close the competition window between activity Poll before sending it.
- Scan or Worker failed to send 0 values, did not update the successful status, and retry after 6 hours.
- `complete` and `partial` It's all a successful sample and updated. `lastReportedAt`; The board must be filtered for accuracy. `scan_status=complete`, partial only indicates the lower bounds.
- App clears timer on exit and terminates Worker without waiting for the scan to be completed.

Schedule Status Enduring in Electron `userData` Unused in the special status file below `~/.pixcode/v2/telemetry-state.json`, avoids and `/report` Process locks and writing semantics for telemetry state compete to avoid changing the measured directory size of the status file.

## Scan Protection

Default protection value:

- Maximum wall clock time: 30 seconds;
- Maximum number of general documents: 200,000;
- Individual Worker;
- Do not follow a symbol link;
- Local IO error continues to scan and tags the result as `partial/io_error`;
- Time or number of files reached the maximum immediately terminate and mark `partial`.

The old synchronous scan of up to 50,000 regular files did not reveal incomplete results. This achieves the removal of themain process sync run-through; The cap is protected only as a Worker resource and cannot be disguised as a full value.

## Feature Impact Brief

| Field            | Value                                                                             |
| ---------------- | --------------------------------------------------------------------------------- |
| Developer intent | Low interference, low frequency reporting. PixCode Data Directory Occupancy       |
| Capability       | `capability.pixcode-data-size-telemetry` / `capability.data-observability`        |
| Change layer     | `commit-effect` + `persistence`                                                   |
| Operating mode   | planning                                                                          |
| Primary seeds    | `getPixCodeDataRootDir`, directory scan, workr, free scheduler, ARMS reporter     |
| Out of scope     | UI, remote machine `~/.pixcode` Disk's remaining space, directory cleanup, review |

### UI Surface Matrix

| User scenario                          | UI entry | Shared implementation           | Display/draft owner | Default/inherit source    | Validation/gating         | Commit action     | Authority/persistence                   | Mode boundary           | Must remain isolated from                         |
| -------------------------------------- | -------- | ------------------------------- | ------------------- | ------------------------- | ------------------------- | ----------------- | --------------------------------------- | ----------------------- | ------------------------------------------------- |
| Desktop Local Data Occupancy Telemetry | none     | Desktop main scheduler + Worker | none                | `getPixCodeDataRootDir()` | due/idle/task/scan limits | ARMS `sendCustom` | Worker snapshot + local scheduler state | desktop app-global only | renderer, remote host, mobile replay, task stream |

### Shared And Divergent Behavior

| Concern   | Shared across surfaces         | Deliberately different                            | Why it matters for this change                    |
| --------- | ------------------------------ | ------------------------------------------------- | ------------------------------------------------- |
| Data root | services path source of truth  | default/custom root only changes `data_root_kind` | Can't put Electron userData As business data root |
| Timing    | one app-global scheduler       | each device has stable jitter                     | Prevent concentration of IOs and reporting peaks  |
| Runtime   | main dispatches and reports    | Worker owns traversal                             | Avoid blocking Electron Main                      |
| Delivery  | existing ARMS resource channel | remote/mobile receive nothing                     | No contamination. continuous/replayable Status    |

### Feature Relationships

| Rank           | From                    | Semantic edge               | To                         | Condition                   | Why inspect it                                | Evidence          |
| -------------- | ----------------------- | --------------------------- | -------------------------- | --------------------------- | --------------------------------------------- | ----------------- |
| must-inspect   | scheduler               | resolves-root-through       | `getPixCodeDataRootDir`    | after dataBaseDir bootstrap | Custom Data Catalogue must be valid           | code/spec         |
| must-inspect   | Worker                  | returns-bounded-snapshot-to | Desktop main               | due and eligible            | Can't run through directories                 | code/test         |
| must-inspect   | Desktop main            | reports-through             | ARMS RUM                   | complete/partial result     | Single certificate and device dimension owner | code/test         |
| should-inspect | Host runtime task count | gates                       | scheduler                  | Agent running               | Do not fight disk with user jobs              | code/test         |
| invariant-only | data-size event         | must-remain-isolated-from   | conversation/task realtime | all modes                   | Do Not Enter continuous/replayable            | architecture/spec |
| invariant-only | local data root         | must-not-inspect            | remote `~/.pixcode`        | SSH/WSL/Docker/server       | Do not touch remote user files                | spec              |

### State Owners And Commit Sinks

| State/fact       | Draft/display owner | Authoritative owner        | Commit command/service  | Persistence/cache             | Evidence  |
| ---------------- | ------------------- | -------------------------- | ----------------------- | ----------------------------- | --------- |
| data root        | none                | services path config       | `getPixCodeDataRootDir` | setting/dataBaseDir           | code      |
| due time         | none                | Desktop scheduler          | timer decision          | dedicated userData state file | spec/test |
| idle eligibility | none                | Electron main observations | scheduler decision      | none                          | code/test |
| scan result      | none                | one-shot Worker            | worker message          | none                          | code/test |
| final event      | none                | Desktop main               | `armsRum.sendCustom`    | ARMS                          | code/test |

### Must-Preserve Invariants

| Invariant                                  | Surfaces/modes           | Proof needed             | Evidence         |
| ------------------------------------------ | ------------------------ | ------------------------ | ---------------- |
| no synchronous directory traversal in main | desktop all platforms    | scanner runs in Worker   | unit/build       |
| no user path/name in payload               | default/custom data root | exact payload test       | unit             |
| at most one successful report per 24h      | restart/long-running app | persisted scheduler test | unit             |
| running PixCode task always blocks scan    | normal/fallback window   | state-machine test       | unit             |
| partial is distinguishable from complete   | limit/error cases        | scanner + payload test   | unit             |
| remote/mobile delivery unchanged           | local/remote/mobile      | no protocol/schema edits | static invariant |

### Codegraph Evidence

The current environment does not provide a codegraph tool, using live `rg` Caller scan substitute:

| Seed                                | Query        | Direct callers / key path                           | Depth | Interpretation                                          |
| ----------------------------------- | ------------ | --------------------------------------------------- | ----- | ------------------------------------------------------- |
| `configureDesktopResourceTelemetry` | callers      | Desktop main ARMS-ready bootstrap                   | 1     | Existing source reporter owner                          |
| `hostRunningTaskCountMap`           | callers      | Host task reporter → main map → app lifecycle count | 2     | Queues are not added when running task fact is reusable |
| `getPixCodeDataRootDir`             | callers      | services path source + local data writers           | 1     | The authoritative path of the detected directory        |
| `perf_resource_disk_space`          | text callers | resource flush + monitoring docs/tests              | 2     | Old error calibration downline range                    |

### Graph Drift Candidates And Delta

- The current chart is only generic. `capability.data-observability`, missing local data directory size, worker owner, low interference schedule and remote/mobile Segregation.
- This achieves new `capability.pixcode-data-size-telemetry` Nodes, spec/code Seeds and above are not variables.

### Unresolved Questions

None. Directory caliber, logical byte, 24 hour cycle, equipment jitter, free door control, 6 hours fallback, scanning limits, partial syntax, privacy fields and local-only borders have been confirmed by the user.

## Case Planning

### Boundary Decisions

| Boundary  | Decision                                | Includes                     | Excludes / prunes                 | Source              |
| --------- | --------------------------------------- | ---------------------------- | --------------------------------- | ------------------- |
| data root | `getPixCodeDataRootDir()`               | default/custom local root    | Electron userData, remote root    | user + code         |
| schedule  | 24h + device jitter                     | startup and long-running app | fixed wall-clock batch            | user                |
| idle      | 5min OS idle + app background + no task | 6h fallback                  | system-wide external probes       | user + architecture |
| scan      | Worker, 30s/200k cap                    | regular file logical bytes   | symlink targets/allocation blocks | user                |
| payload   | one primary size + quality metadata     | complete/partial             | path/name/task/workspace          | user + privacy      |

### Dimensions And Pruning

| Dimension       | Values / equivalence classes                     | Include?                | Reason                                |
| --------------- | ------------------------------------------------ | ----------------------- | ------------------------------------- |
| root            | missing/default/custom/nested files              | yes                     | path source and scan behavior         |
| due             | fresh/due/overdue >6h                            | yes                     | timing and fallback                   |
| activity        | idle/background, active/foreground, task running | yes                     | eligibility guards differ             |
| result          | complete/time limit/file limit/io error/failure  | yes                     | payload and retry semantics differ    |
| platform        | macOS/Windows/Linux                              | representative + static | Worker uses Node fs; no shell command |
| client/delivery | desktop continuous/mobile replayable             | pruned by invariant     | event never enters delivery pipeline  |
| remote kind     | local/SSH/WSL/Docker                             | pruned by invariant     | only local app-global data root       |

### Accepted Cases

| Case ID       | Setup                             | Action            | Assertions                                 | Evidence layers      | E2E status |
| ------------- | --------------------------------- | ----------------- | ------------------------------------------ | -------------------- | ---------- |
| DATA-SIZE-001 | nested regular files              | scan              | exact byte/file/directory counts, complete | filesystem + unit    | not-needed |
| DATA-SIZE-002 | more files than limit             | scan              | partial/file_limit, value is lower bound   | filesystem + unit    | not-needed |
| DATA-SIZE-003 | zero time budget                  | scan              | partial/time_limit                         | filesystem + unit    | not-needed |
| DATA-SIZE-004 | due + idle + background + no task | scheduler check   | one scan/report, persist success           | state machine + unit | not-needed |
| DATA-SIZE-005 | due + user active before 6h       | scheduler check   | no scan, retry in 5min                     | state machine + unit | not-needed |
| DATA-SIZE-006 | overdue wait >=6h + no task       | scheduler check   | fallback scan despite foreground activity  | state machine + unit | not-needed |
| DATA-SIZE-007 | any due state + task running      | scheduler check   | no scan                                    | state machine + unit | not-needed |
| DATA-SIZE-008 | partial result                    | build/send event  | primary bytes + quality fields, no path    | payload + unit       | not-needed |
| DATA-SIZE-009 | recent persisted success          | restart scheduler | no report before 24h+jitter                | persistence + unit   | not-needed |
| DATA-SIZE-010 | report reservation write fails    | due collection    | scan may finish, but no event is sent      | state machine + unit | not-needed |
| DATA-SIZE-011 | task starts before final send     | finish scan       | abort without reporting                    | state machine + unit | not-needed |
| DATA-SIZE-012 | restart inside daily jitter       | restore scheduler | wait until effective due time              | persistence + unit   | not-needed |
| DATA-SIZE-013 | persisted state read/parse fails  | start scheduler   | no scan/report; retry state read after 6h  | persistence + unit   | not-needed |

### Planning Handoff

| Item             | Destination                   | Status     |
| ---------------- | ----------------------------- | ---------- |
| Spec update      | this file + performance docs  | complete   |
| Case catalog     | Accepted Cases above          | complete   |
| Coverage matrix  | non-UI/non-conversation       | not-needed |
| Decision backlog | none                          | complete   |
| E2E handoff      | bounded local worker behavior | not-needed |
