# ZCT-2099792881319157760: Provider File Lock and Configuration Disappearance Investigation

- Investigation date: 2026-09-15.
- Main incident: 2026-09-13, Windows desktop version 3.12.1, release build `dfc10615`.
- Materials: feedback attachment `284720`, `pixcode-logs-full-20260915-173012.zip`. Six Desktop / CLI run logs from September 13–15 were reviewed, 58,443 lines in total.
- Scope: investigate the September 13 configuration file lock failure, the disappearance of personal Providers, and the recovery behavior. The September 15 configuration validation failure has been confirmed by the feedback follower to be the user manually breaking the configuration, and is handled as a separate issue.
- Status: investigation report; no fix implemented. The configuration degradation and recovery defects are confirmed; the specific trigger of the repeated lock timeouts at the scene has not yet been determined.

Conclusion: multiple processes perform exclusive polling of the same personal Provider configuration, creating persistent reader contention. During parts of the scene, lock acquisition timed out, and the read layer converted the exception into an empty personal configuration, causing Providers to disappear from the available state and potentially blocking subsequent message execution. After reads recovered, the recovery notification could also be missed because the on-disk content version had not changed. The Sunday abnormal-operation delay correlates with frequent minimization, but the available materials cannot determine whether the delay came from system scheduling, I/O, game load, or screen lock.

## 1. Reconstructing the Full Problem Path

### 1.1 Files and State Involved

| Object                                       | Role                                                                             | Relation to this problem                                                                                                                     |
| -------------------------------------------- | -------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------- |
| `provider_config.json`                       | Stores personal Providers, model rules, and other configuration                  | The target file that failed to read                                                                                                          |
| `provider_config.json.lock/owner-*.json`     | Implements a cross-process exclusive lock with a directory and owner files       | Even pure polling creates, writes, and deletes this lock metadata                                                                            |
| In-memory Provider Registry                  | Provides available Providers to model settings, model selection, and the runtime | May receive an empty personal configuration and keep the degraded state after the fault recovers                                             |
| `setting.json` and its independent file lock | Stores app preferences, the last workspace, and other information                | Repeated saving is a side finding; it does not directly occupy the Provider file's lock                                                      |
| SQLite session database                      | Stores sessions and related data                                                 | A different mechanism from the JSON file directory locks above; no evidence was found that a migration failure directly triggered this fault |

### 1.2 The Full Path

```text
The Host and multiple Agents use the same Personal Provider configuration path
Each Repository schedules a poll roughly every 1 second by default
                         ↓
Reads and updates use the same exclusive lock, so readers also wait on each other
Every successful lock acquisition creates the directory, writes the owner, and re-checks ownership
                         ↓
During some periods operations complete noticeably more slowly, which may amplify lock contention
[Inference: which PID and which step slowed down at the scene is not yet confirmed]
                         ↓
Some requests still do not succeed within the lock-acquisition wait budget and report a lock timeout
                         ↓
The polling failure emits poll-error, triggering an upper-layer refresh and a new read
                         ↓
The new read() also fails, catches the exception, and successfully returns an empty Personal Overlay
                         ↓
The Registry publishes a new available state based on this empty personal configuration
Personal Providers / models disappear, and subsequent messages may fail to create a model
                         ↓
Later polling succeeds and reads back the original on-disk content version R1
The Repository still remembers R1, considers the content unchanged, and sends no change
                         ↓
Downstream may keep the degraded view until another refresh or a restart
```

The default 8 seconds is the wall-clock wait budget for one cross-process lock acquisition; it does not include the preceding in-process FIFO queueing, and it is neither a single `readFile` timeout nor a deadline for lock-holding operations. A timeout does not mean another process held the lock continuously for 8 seconds; it may also be the accumulated exhaustion of the budget by repeated contention, retries, or operation-completion delays.

The next poll round is scheduled only after the previous one completes; the default 1-second interval cannot be converted into a strict fixed number of executions per second during the abnormal period. An ordinary `read()` also includes legacy configuration import and format-normalization write-back; pure polling does not modify the configuration body, but it takes the same lock.

### 1.3 Timeline

The table below uses the Host messages' inner times. The outer times in the Desktop log are Main's receive and forward times, and the two may differ by a delay.

| Time                         | Log facts                                                                                                                                  |
| ---------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------ |
| 15:44                        | After upgrading to 3.12.1, loading was normal; the Host Registry's `providerCount=8`                                                       |
| 18:07:56–58                  | Host 30660 loaded the configuration normally; then four Agents completed database migration checks                                         |
| 18:38:10–19:08:02            | Round one: 11 polling warnings, 16 read degradations, 26 lock timeouts and 1 `mkdir EPERM` in total                                        |
| 19:10:10                     | New Host 31780 loaded normally and recovered to 8 Providers; the personal configuration content version matched the earlier normal startup |
| 19:23:51–19:27:06            | Round two: 1 polling warning, 5 read degradations, all lock timeouts                                                                       |
| 19:28:59                     | New Host 25264 loaded normally and recovered to 8 Providers again; the personal configuration content version was the same                 |
| 20:24:48–20:28:50            | Round three: 4 polling warnings, 4 read degradations, all lock timeouts                                                                    |
| 20:34:49, 20:35:03, 20:35:12 | The same task accepted three short inputs in a row, all failing at the model creation stage with `provider_not_found`                      |
| 21:40, 22:11                 | Later startups still loaded 8 Providers normally; the personal configuration content version was the same                                  |
| 22:13–22:14                  | 1 Provider deletion and 2 successful Provider Overlay save RPCs occurred                                                                   |
| 22:15                        | At Host startup, 7 Providers loaded; the personal configuration content version had changed                                                |

The whole day totals 16 polling warnings and 25 read degradations, i.e. 40 lock timeouts and 1 lock-directory creation failure. The whole-day counts cannot all be attributed to round one. Provider counts compare only the Host's `Provider Registry ready` event and do not mix in other layers' `providerCount`.

This timeline supports that during the fault mainly in-memory configuration degradation occurred, while the original on-disk configuration could still be read back after a restart. This round's `read()` returning an empty configuration does not itself overwrite the disk; `update()` re-reads the disk inside the lock before applying changes, so it cannot be inferred that "any save after degradation would write the disk empty".

### 1.4 Impact and Recovery Boundaries

- During round one there were still model network completion records for 31 distinct requests, of which 24 used the original custom provider model and 7 used account models. Running tasks and the configuration list can be in different states; a task continuing to output does not prove the configuration view is healthy.
- The three `provider_not_found` failures at 20:34–20:35 show that subsequent messages can indeed fail to execute. The Host send RPC returning `OK` means only that the request was received, not that the subsequent task executed successfully.
- The same Host's polling warnings reappeared multiple times, while the code warns only on the first of a run of consecutive failures and resets after a successful read. There were therefore successful polls in between, and it cannot be concluded that the whole evening was blocked by the same residual lock.
- Of the 40 timeouts, 33 have a nested cause carrying the native `mkdir EEXIST` fields, and 7 carry only `code=EEXIST`. The latter point strongly at the post-lock-creation ownership re-check branch, but without the original message/stack the specific failing sub-condition cannot be confirmed.
- An existing isolated probe verified the mechanism of "after a read failure the Registry becomes empty, the disk read recovers but the Registry does not recover automatically, and it recovers after an explicit refresh". Fault injection of lock delays and deletion failures proves only that the defect can occur, not that the scene experienced the same injection conditions.

## 2. What Was Special About the System Environment at the Time

### 2.1 Comparing Sunday with Monday and Tuesday

| Metric                               | September 13, Sunday | September 14, Monday | September 15, Tuesday |
| ------------------------------------ | -------------------: | -------------------: | --------------------: |
| Minimize commands                    |                   21 |                    5 |                     2 |
| Settings-save stage pairs            |                  264 |                  211 |                   265 |
| Median settings-save stage duration  |                  7ms |                  5ms |                   5ms |
| Maximum settings-save stage duration |             16,626ms |                 26ms |                  36ms |
| Settings-save stages over 1 second   |                    3 |                    0 |                     0 |
| Provider file lock timeouts          |                   40 |                    0 |                     0 |

Save stages are paired by the same Host's `writing settings` / `write done` inner times, with no unpaired records. This duration includes directory operations, compatibility-field reads, locking, writing, replacement retries, and execution scheduling; it is not the physical disk write duration, nor does it cover the whole `setting.update` RPC.

Monday and Tuesday still used 3.12.1 and the same custom Provider; the problem was not eliminated by a fix upgrade. On Monday most startups still had four Agents, with an additional subproject Agent during some periods; Tuesday's main usage periods likewise had four Agents. Both days had actual configuration changes and task execution, with 159 and 149 model network completion requests respectively.

Monday had other model parameter, upstream response, and network errors, but no Provider configuration load degradation. The configuration validation failure starting Tuesday 17:20 belongs to the confirmed manually broken configuration and cannot be merged with the Sunday file lock problem. The Tuesday attachment covers only up to 17:30, and the degraded version's results after that are not directly proven by that attachment.

### 2.2 Minimization Is a Correlated Clue, Insufficient on Its Own to Trigger

The time correlation in round three is relatively concentrated:

| Minimize | Next Provider polling warning |         Interval |
| -------- | ----------------------------- | ---------------: |
| 20:24:30 | 20:24:48                      | About 18 seconds |
| 20:25:04 | 20:25:18                      | About 14 seconds |
| 20:26:03 | 20:26:18                      | About 15 seconds |
| 20:27:40 | 20:27:51                      | About 12 seconds |

But earlier on Sunday many minimizations were normal, and after the one at 20:35 no further lock warnings appeared. Minimizations during running tasks also occurred on Monday 09:31 and 14:44 and Tuesday 12:47, after which the tasks completed with no lock timeouts. Therefore "multiple Agents + minimization" is not a sufficient trigger condition.

The user behavior looks more like repeatedly checking the app during a long-running task, then after the fault checking settings and trying to recover: at 18:42–18:44 settings and Provider views were read in a concentrated burst, at 18:59 the PixCode built-in explorer was opened, and after the restarts at 19:10 and 19:29 the original task was resumed and input continued. Some RPCs are automatic queries and cannot each be interpreted as clicks; without a complete focus/restore trajectory, the background dwell time of each occasion cannot be reconstructed either.

### 2.3 Current Judgment and Conclusions That Cannot Be Drawn

The direction with more support at present is: during some periods on Sunday, abnormal runtime delays occurred, amplifying the contention of multi-process exclusive polling; on Monday and Tuesday the same behavior did not recur. Where exactly the delay came from remains to be confirmed.

- There are no scene records of game processes, other foreground apps, or whole-machine resource load, so it cannot be concluded that the user was playing a game at the time or that resources were saturated.
- Version 3.12.1 did not record screen lock, unlock, system sleep, or wake events, so these behaviors cannot be excluded based on the absence of logs. Screen lock is not system sleep; the run logs also do not support the whole fault window being in traditional system sleep continuously.
- "Keep the computer running" was off in all three days' records, but actual system sleep cannot be inferred from that.
- The logs have no disk-full errors such as `ENOSPC` or `SQLITE_FULL`, and no free-space data at fault time; disk full cannot be concluded, nor can it be claimed that insufficient space is thoroughly excluded.
- The most recent set of database migration checks completed at 18:07:58 and the first Provider error was at 18:38; no evidence was found that a migration failure directly triggered this lock fault.

Microsoft's documentation describes that window visibility affects the QoS of a process and its descendants, with minimized or fully occluded counting as Low; some power-saving policies carry battery-power conditions. This provides an investigation direction on system scheduling, but it cannot prove the specific delay source in this case. [Windows QoS](https://learn.microsoft.com/en-us/windows/win32/procthread/quality-of-service)

Later, Electron's screen lock, unlock, sleep, and resume events can fill in the state records without scanning the user's other apps. [Electron powerMonitor](https://www.electronjs.org/docs/latest/api/power-monitor)

## 3. The Core Design Defects of Provider

### 3.1 High-Frequency Read-Only Access Also Uses an Exclusive Lock

Configuration changes need to sync between the Host and Agents, so the functional purpose of periodic reads is reasonable. The current implementation has multiple processes independently polling the same file, makes pure readers mutually exclusive, and writes and deletes lock metadata before and after every successful read, creating persistent contention that is sensitive to abnormal completion delays.

The improvement goal should be to reduce repeated reads and unnecessary reader mutual exclusion; this is not equivalent to directly specifying "it must become a read-write lock". An ordinary `read()` includes import and normalization write-back, so pure reads must first be distinguished from read-modify-write operations before the cross-process consistency scheme is decided. Simply removing the lock from all reads or extending the timeout is not a complete design.

### 3.2 Treating a Temporary Read Failure as a Valid Empty Configuration

A lock timeout means the latest configuration was not obtained; it does not mean the user deleted all personal Providers. At present `read()` catches the error and successfully returns an empty Personal Overlay, so the Registry replaces the original state as if it were a legitimate configuration.

The constraint to maintain: temporarily unreadable must not masquerade as a genuinely empty configuration; when a valid snapshot already exists, one temporary read failure should not clear it. The first-startup case with no valid snapshot at all should also explicitly express unavailability, not disguise itself as the user not having configured anything yet.

### 3.3 Fault Recovery Looks Only at File Content and Does Not Cover Downstream State

The Repository has recorded content version R1; after a read failure the Registry receives an empty configuration, but the Repository's observed version may still retain R1. When polling later succeeds and reads back R1, it returns early because the version is the same, missing the recovery notification the downstream needs.

```text
Normal: disk R1, observed version R1, Registry normal
Failure: disk R1, observed version R1, Registry degraded to empty
Recovery: disk R1, version unchanged → no notification → Registry may still be empty
```

The constraint to maintain: unchanged file content does not mean unchanged service state; when a read recovers from failure to success, consumers must be able to recover to the valid state. The UI already subscribes to the Registry, so a missing upstream recovery event must not be misdiagnosed as the page not responding to Registry changes.

Fix priority: first ensure a read failure does not destroy the existing available configuration and that state updates correctly after recovery; then optimize reads and lock contention. A separate design and regression scenarios are needed before the later implementation, and this report does not indicate that the final lock scheme has been decided.

## 4. Incidental Findings

### 4.1 Workspace Information Unchanged, Yet setting.json Is Saved Repeatedly

The purpose of saving workspace information is to restore the last opened workspaces, their order, and the active item at the next startup. `TabStore` also stores workspace/settings tabs, the current active tab, and sidebar expansion state; the persistence listener subscribes to the whole store and only after a 300ms debounce extracts `lastWorkspaceSession` and `lastActiveTabIndex`.

The listener layer does not compare the extracted result, and the service layer does not compare the old and new settings after merging either. So effective changes such as opening, closing, or reordering workspaces save, and operations that do not change these two fields — opening the settings page, collapsing a project, re-activating an existing workspace — may also save.

```text
Open the settings page or collapse a project
          ↓
TabStore notification → 300ms debounce
          ↓
The extracted workspace list and active index are the same as before
          ↓
setting.update is still called → merge the full settings → write back via temp-file replacement
```

The 300ms debounce only coalesces dense events; it is not responsible for content deduplication, nor is it a fixed save every 300ms. The minimize command itself only minimizes the window and does not directly save settings, so save logs after minimization cannot be interpreted as minimization necessarily writing to disk.

Of the 263 adjacent pairs among Sunday's 264 save log objects, 261 pairs are identical. This statistic is unaffected by redaction placeholders, but the logs lack call arguments and call stacks, so not all repeated writes can be attributed to this one listener entry point; the actual disk write also merges compatibility fields, and it is not claimed that the disk bytes are identical every time either.

The relation to the main problem has only two layers:

1. Repeated saving adds file operations, lock metadata, and scheduling burden — reducible extra overhead.
2. The abnormally slow saves in the same period provide corroborating evidence that the shared runtime environment experienced delays.

`setting.json.lock` differs from `provider_config.json.lock`, and ordinary workspace settings saves do not directly hold the Provider lock. It has not been proven that repeated saving caused this lock timeout; Monday and Tuesday still had many repeated saves without this fault occurring.

### 4.2 Low-Level Lock Release Failures Are Ignored, with Insufficient Diagnostics

Exceptions from deleting the owner and deleting the lock directory during release are ignored. If an owner file remains and its PID is still alive, later requests may continue to treat it as a live lock, forming persistent waits. This risk exists in the low-level utility, but it is not the confirmed scene trigger this time; the only `EPERM` clearly occurred at `mkdir` and cannot be interpreted as a deletion failure during release.

This is an incidental public-utility problem; placing it in this section does not mean its potential impact is small. Release errors need to be made visible, and at the end of a slow request or a failure the necessary summary information should be recorded: waiter and owner PIDs, liveness judgments, attempt counts, queue/acquire/hold/release durations, the ownership re-check failure condition, and the original error type. When necessary, read the available space of the containing volume asynchronously on failure.

These records should be limited to slow requests, exceptions, and system state transitions — not printed every round — and must not include configuration bodies or API Keys. File-operation completion duration still cannot be directly named physical disk delay.

### 4.3 Investigation Basis and Follow-Up Handoff

The source was checked against release build `dfc10615`, and the following core files showed no differences from the workspace at investigation time:

| Focus                                                        | Source entry point                                                                                 |
| ------------------------------------------------------------ | -------------------------------------------------------------------------------------------------- |
| Personal configuration read, write, polling, and degradation | `packages/provider-node/src/personal-provider-config-repository.ts`: `read`, `update`, `#pollOnce` |
| Configuration-layer forwarding and Registry publishing       | `packages/provider/src/config-service.ts`, `packages/provider/src/registry-service.ts`             |
| In-process queueing and file lock budget                     | `packages/shared/src/node/privateFilePersistence.ts`: `withFileLock`                               |
| Cross-process ownership re-check and release                 | `packages/shared/src/node/atomicFileLock.ts`: `acquireFileLock`                                    |
| TabStore and the persistence listener                        | `packages/ui/src/store/tabStore.ts`, `packages/ui/src/hooks/useTabPersistence.ts`                  |
| Workspace serialization fields                               | `packages/ui/src/root/remoteWorkspaceSessionPersistence.ts`: `buildRemoteWorkspacePersistPatch`    |
| Settings update and actual disk write                        | `packages/services/src/setting/settingService.ts`: `update`, `writeSettings`                       |

The key location points in the original attachment are as follows; line numbers are counted after decoding the original files and include no user configuration bodies:

| File                                        | Line numbers               | Content                                                                                |
| ------------------------------------------- | -------------------------- | -------------------------------------------------------------------------------------- |
| `logs/2026-09-13.log`                       | 11184, 11187               | The first polling lock fault and the subsequent read degradation                       |
| `logs/2026-09-13.log`                       | 11965                      | The `EPERM` creating the lock directory                                                |
| `logs/2026-09-13.log`                       | 14186, 14189               | The 16.626-second settings-save stage                                                  |
| `logs/2026-09-13.log`                       | 14652, 16404, 23497, 23872 | Later startups reloading the normal configuration                                      |
| `logs/2026-09-13.log`                       | 22729, 22733, 22734, 22735 | Minimization, the 12.314-second save, and the Provider lock warning in the same period |
| `.pixcode/cli/log/pixcode-2026-09-13.jsonl` | 5216, 5221, 5226           | Three subsequent messages failing to execute due to `provider_not_found`               |

A small number of bare redaction placeholders in the CLI export log cause JSON parse failures; during the investigation the placeholders were normalized only in memory before reading, the original was not modified, and this was not used as evidence of file corruption. The complete user logs are not stored with this report; later access should go through the feedback ticket attachment.
