# windows-runtime-host

Kernel process ownership boundaries for Windows CLI. The Host is responsible for routing, and the native helper exclusively occupies the Job handle.

Invariants:

- When the CLI is created, it is grouped by the Job attribute and remains suspended. It will be started only after the Host is installed to monitor; if it cannot be hosted, it will refuse to start.
- stdio is passed as is, and the independent named pipe only passes life cycle control. The real CLI PID is separate from the helper PID.
- EOF → 1800ms normal ending → TerminateJobObject → kernel ActiveProcesses=0 → helper exits.
- close does not destroy the control connection and does not release ownership after timeout. Subsequent closes re-observe the same Job without resetting the native grace.
- Helper or Host crash triggered cleanup by KILL_ON_JOB_CLOSE / parent process handle disconnected from control.
- When empty is not received, first confirm that the helper has exited, and then verify it as read-only based on the unique job name; it will only be released when the job does not exist or the active members are zero. If the verification fails, the ownership will be retained and the request will be retried next time.
- No persistence, no migration of sessions, and no replacement of ownership through PID/PPID query.
