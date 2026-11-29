# Windows CIM Process clean-up and alarm noise-reduction design

## Objective

Remove in Windows 10 and above WMIC Process query backend, use PowerShell `Get-CimInstance Win32_Process`♪ And will ♪ Agent Process cleanup error alerts to fail and drops `runtime process tree cleanup incomplete` The wrong alarm, while maintaining PID (scoffs) fail-closed Safe borders.

## Non-target

- No change. `transport_ready` / `functional_ready` Two-stage Helper start-up protocol.
- Not just naked. PID Call `taskkill /PID /T /F`; Still held by Host and confirmed surviving custody `ChildProcess` Root handles are independent ownership evidence, not naked. PID Deal.
- Do not introduce Windows Job Object; The programme is designed separately.
- Do not expand the Windows process to clean up deadline.

## Design

### CIM capability

Local Host maintenance during life cycle PowerShell/CIM Capability status. First full volume CIM The query completes real capability confirmation and caches and does not trigger an additional detection process; Capability detection must be verified. `powershell.exe` and `Get-CimInstance Win32_Process` True callability, rather than checking only the existence of enforceable documents.

The state of capacity is at least differentiated by:

- `cim`: Current Host Executable CIM query.
- `identity-unavailable`: PowerShell does not exist, is prevented by strategy or is not available for this round of queries.

Hard failure can be cached within the host life cycle; A single timeout is not allowed to permanently contaminate the follow-up cleanup, which still needs to be allowed to retest the next round.

### Process snapshot and force verification

Agent cleanup starts with a full range of different steps CIM Query, press PID Create Index, Save `pid`,`parentPid` And normative. `CreationDate`. Future generations will only be derived from this snapshot and controlled root life cycle.

Graceful has to be known in the snapshot for the Force phase after it's out and waiting. root/descendant Direct. CIM Status review. There are only future generations. PID Match with CreationDate to allow execution `taskkill /PID /T /F`; Continue when query failed, timeout or identity is not matched fail-closed. There's another restricted exception: cleanup not entering. `unverifiedRootOnly`, and original hold by Host `ChildProcess` Still Satisfied `exitCode/signalCode` Both. `null` The handle will send a signal and confirm it. PID When surviving, execute the root only `/T` or deadline `/T /F` Go to the bottom. This exception does not allow the route of root PID Rediscovering or claiming descendants does not allow for the non-revision of descendants `/F` Objective.

```text
Host init
  -> CIM capability (cached)
  -> cim / identity-unavailable

Agent spawn
  -> one full CIM snapshot
  -> PID index + parent links + CreationDate

cleanup
  -> EOF + graceful taskkill
  -> targeted CIM identity recheck
  -> exact match: taskkill /PID /T /F
  -> managed root handle still live: root-only /T /F fallback
  -> unavailable/mismatch descendant: no bare PID force, observe deadline
  -> unverifiedRootOnly: no handle fallback, observe deadline
```

### Alert policy

`cleanupManagedProcessWithRetry` The first failure is only a record of recovery. `warn` And keep the original error; Retry is ultimately considered successful when success is achieved and does not produce an error alarm. Only when retry also fails will the final record be recorded `error`, and keep the final error as the return value.

## Acceptance and inspection standards

1. Code and test are not active again `wmic.exe`.
2. WMIC Not when it does not exist `wmic.exe ENOENT` warning.
3. PowerShell/CIM Full-scale snapshots of available time, targeted identity reviews and force behaviour remain correct.
4. `identityVerification: "unavailable"` / `unverifiedRootOnly` Paths Still fail-closed, don't send naked PID `/F`; The exception to the controlled live root handle can only function in root and cannot spread to future generations without review.
5. cleanup failed for the first time, retry failed without the ultimate error; Two failures only result in one final error.
6. Related Windows Monometric Agent . Process manager is singled out.
7. Retrieval test over orientation CIM "in case of failure of review" root-only `/F` Bottoms, and... `unverifiedRootOnly` Do not send any root below `/F`.
