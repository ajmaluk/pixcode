# 3.16.2 Old format locked after upgrade PID Reuse Residues

Status: ready-for-human

belong to:[01 Dispensary records](01-source-server-startup-failure-triage.md) Category B, supplementary `e9c1bc2e8b`.

## phenomena

`e9c1bc2e8b` The identity of the lock-in process is determined to be stale if it is inconsistent. 3.16.2 No identity field written locks, still press `kill(pid, 0)` Determination (`packages/pixcode-server-cli/src/runtime/lock.ts:231-249`). As old as the remote restart. PID Falling on other survival processes with users (e.g. this connected shell or sshd session) the first connection after upgrade will still lock: fallback report `exited before ready (code=1)`, service mode reports time out until the process exits.

## Confirmed

Probes (repeated, real module boundaries): with branch `DataRootLock`, write lock in 3.16.2 `{pid, acquiredAt, ownerToken}`,`pid` It's not about survival, it's about survival, it's about survival. `acquire()` Report! `Another PixCode Server instance is already running`.

## Why didn't you change this one?

`e9c1bc2e8b` The rule is intentionally retained: the old lock is pressed PID It's decided that the old version that's still running, Supervisor, will not be robbed of the new edition. Changing it requires first confirmation of trade-offs.

## Alternative orientation (to be confirmed)

There's an old lock. `acquiredAt`.(b) The locking process must be initiated before the lock is removed; If it should... PID Current process starts later than `acquiredAt` Yeah. PID Reused, can be sentenced to stale. Linux. `/proc/<pid>/stat` Starttime with `/proc/stat` The btime conversion, macOS Use it. `LC_ALL=C TZ=UTC ps -o lstart=` Press UTC Parsing (ps by time zone output of the call process); The status quo is maintained when it is not read.
