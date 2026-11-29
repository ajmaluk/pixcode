# The lock cannot be retrieved, remote connection access failed and misstated as "connect timeout"

Status: needs-info

belong to:[01 Dispensary records](01-ticket-triage.md). Worksheets: ZCT-2113066013935316992. Line number by `v3.16.2` Yes.

## phenomena

Windows User Connection SSH Equipment, four times, about 8s. `Timed out after 8018ms waiting for the PixCode file lock`, the interface displays the Connection Timeout, the phase label is probe. In the same session. `setting.update` And 8s lock timed out. `getSnapshot` Two times about 8s. The last session was on the same path 136ms and it was connected.

## Identified mechanisms for failure

```text
SSH new connection → connectSourceServerTarget(host/index.ts:1970)
 └─ manager.connect, membershipIntent ?? "add" (sourceServerConnectionManager.ts:348)
     └─ admitConnection(:826-831)→ intent=add → service.saveHost(remote-projects/connection-membership.ts)
         └─ SQLite writes hosts → await changed()（remote-projects/index.ts:162-181）
             └─ publishProjectChange → settingService.update({})（services/src/node.ts:2162-2166）
                 └─ withAtomicFileLock(~/.pixcode/v2/setting.json)（setting/settingService.ts:228）
                     └─ acquireFileLock waits up to 8s (fs/atomicFileUtils.ts:10) → owner PID is judged to be "alive" → timeout
 └─ The copy contains “Timed out” → remote-connection-timeout → UI “Connection timeout”; the stage label stops at the default value probe
```

- The lock is from the Windows `%USERPROFILE%\.pixcode\v2\setting.json.lock`(INDISTINCT LOCK) It's not a remote lock. The remote device is not involved.
- The judge will only see. PID:`shared/src/node/atomicFileLock.ts:55-62`♪ Only `ESRCH` Quitting), `:72-88`(Lock age is no longer available) PID The lock is in effect. Windows, go. PID Reused or the process does not have the right to open (`EPERM` They're all considered to be alive, locked and never recovered.
- The release failed silently. `atomicFileLock.ts:218-224`).
- Proof (real) v3.16.2 `acquireFileLock`): owner PID Quits 2ms recovery; owner PID Alive or otherwise `EPERM` 8002ms Timeout, Case and Case `EEXIST` Same as the user. Limit: in macOS Simulate Up `EPERM`, does not run on Windows.

## Unknown

Holders of locks (available materials cannot be distinguished):

- H1: The lock left over from the last minute. PID Reused or not entitled to open on Windows.
- H2: Current Main/Host Release failed after locking (e.g. poisoning software or indexer occupation) `rmdir` Failure, failure to swallow.

## Design defects (to be confirmed and modified)

1. Locking is the only way to do it. PID, no process identity or lease (distant) `7c9139f8b0` Boot_id +starttime has been used to solve similar problems; Windows available process creation time), or yes PID The locks also have an age limit.
2. Release failed without log.
3. Connection access relies on the Old Field Settings Projection writing: SQLite has been submitted and the projection failed to make the whole connection fail. SQLite is the only source of fact, and it needs to be confirmed whether the projection failure should be downgraded to a warning and retry.
4. This lock should not be counted as timed out. `remote-connection-timeout`, the stage label should not stop at probe.

## 3.16.3 Status

Not repaired.`v3.16.2..HEAD` No change. `atomicFileLock.ts`,`settingService.ts`,`atomicFileUtils.ts`,`remote-projects`,`connectionErrors`;`e69dc8d551`,`7c9139f8b0` It's a long end. server-cli The lock.

## To be completed (not to remove locks)

```powershell
Get-ChildItem -Force "$env:USERPROFILE\.pixcode\v2\setting.json.lock"
Get-Content "$env:USERPROFILE\.pixcode\v2\setting.json.lock\owner-*.json" # pid, createdAt
Get-Process -Id <pid>; tasklist /FI "PID eq <pid>" /V; Get-Process PixCode
echo $env:HOME
```

PID Not current PixCode or start later than createdAt → H1; PID Equals to Current Main/Host and createdAt Later than this start-up H2. Ask for restarting PixCode \* Recovered after.

Temporary processing: complete exit from tray PixCode I'm sure you didn't. PixCode.exe, delete `setting.json.lock` Catalogue is then started.
