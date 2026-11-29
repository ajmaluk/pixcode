# Windows Agent Process Tree Cleanup State Machine

## Background

The desktop Host starts an Agent CLI for each workspace. Closing a workspace, restarting the runtime, rotating Computer
Use Helper credentials, and quitting the App must all reclaim the Agent root process and the runtime/MCP
descendants it spawned. Windows does not use POSIX process groups; instead it closes out the process tree through `taskkill /T` and, after identity re-verification,
`taskkill /T /F`.

The existing waiting path is as follows; adding a second waiting semantics is prohibited:

```text
PixCodeAgentProcessManager
  -> PixCodeProtocolClient.disposeAndWait
  -> PixCodeStdioTransport.disposeAndWait
  -> terminateProcessTreeAndWait
  -> waitForProcessTreeTermination
```

The non-waiting `terminateProcessTree` is still used for best-effort dispose; waiting calls must obtain and observe the taskkill flight within the same path.

## Confirmed Defects

Runtime logs confirmed three overlapping races:

1. Waiting reclamation starts graceful `taskkill /T` without exposing its flight, so the waiter cannot observe command completion;
2. When `taskkill /F` has succeeded and the OS PID has disappeared, Node `ChildProcess.exit` may be delivered 1-10 ms late;
   after the waiter returns success, the transport uses the lagging `exitCode` to append the root PID back into the residual result;
3. A process table query shared by multiple workspaces may start before a new Agent spawn. If a new root's cleanup reuses
   this old table it cannot find itself, then correctly fail-closes, but therefore also cannot send taskkill.

All three are cleanup state machine implementation errors, not app auto-update logic, and not the user still running PixCode.

## Safety Invariants

1. A PID only denotes a number, not ownership; before force-killing, the process creation identity must match, or ownership must be proven by a managed
   `ChildProcess` live root handle held by the Host. The handle exception applies only to the root, not to descendants.
2. When identity query fails or times out, unverified descendants and `unverifiedRootOnly` must fail-closed, and sending `/F` to a bare PID is prohibited.
   A managed root that has not entered `unverifiedRootOnly` and whose handle still confirms it is alive is not a bare PID.
3. The pre-exit process tree snapshot remains the sole basis for claiming descendants after the root exits.
4. Non-waiting reclamation must not block the Host event loop.
5. Multi-workspace reclamation must execute concurrently; restoring synchronous or per-workspace serial taskkill is prohibited.
6. Only PIDs still belonging to the original process tree after the absolute deadline arrives are confirmed residuals.
7. Confirmed residuals must continue to be reported as errors to the caller; swallowing real cleanup failures is prohibited.

## State Machine

```text
running
  -> snapshot-query
       |-> query-started-after-root -> verified snapshot
       `-> query-started-before-root -> start fresh query
  -> stdin-eof-requested
  -> graceful-taskkill-in-flight
       |-> os-tree-exited -> wait-child-exit-event ----------> success
       `-> force-deadline
            -> verify-current-identities-in-parallel
                 |-> verified root/descendant -> force-taskkill-in-flight
                 |-> managed root handle live -> root-only force-taskkill-in-flight
                 `-> unverified descendant/root-only -> skip-that-pid-and-observe
                                      |
                                      |-> child-exited ------> success
                                      `-> cleanup-deadline --> confirmed-residual
```

`graceful-taskkill-in-flight`, force flight, and ChildProcess `exit` must be observed concurrently. A taskkill
command returning does not mean Node has delivered the exit event; conversely, root exit does not mean all descendants in the snapshot have exited.

## Deadline Contract

Waiting Windows reclamation uses two upper bounds, taking the earlier of the two:

1. The transport fixes a full-chain absolute deadline from the `disposeAndWait` cleanup start point, covering process table
   snapshot, stdin EOF, taskkill, and exit observation;
2. The waiter still computes this stage's relative deadline from the already-fixed ownership state, avoiding pointless waiting when there is no signal target.

```text
transportDeadlineAt = cleanupStartedAt
  + forceBudgetMs
  + windowsTaskkillTimeoutMs
  + boundedExitObservationGraceMs

waiterDeadlineAt = waiterStartedAt
  + remainingForceAfterMs
  + ownedTargetTaskkillBudgetMs
  + boundedExitObservationGraceMs

effectiveDeadlineAt = min(transportDeadlineAt, waiterDeadlineAt)
```

The waiter's taskkill budget is allocated by the already-fixed ownership state:

```text
                         +---------------------------+
                         | At least one verified target? |
                         +-------------+-------------+
                                       |
                 +---------------------+---------------------+
                 | yes                                       | no
                 v                                           v
waiterDeadline = waiterStartedAt                waiterDeadline = waiterStartedAt
  + forceAfterMs                                  + forceAfterMs
  + windowsTaskkillTimeoutMs                      + boundedExitObservationGraceMs
  + boundedExitObservationGraceMs
```

- `forceAfterMs` defaults to 2,000 ms.
- The process layer default single taskkill cap is 2,000 ms; the PixCode transport waiting path explicitly uses 1,000 ms.
- Graceful taskkill runs concurrently with the force timer from the start of waiting, without stacking one timeout each for the graceful and force commands; the deadline retains only one terminal taskkill cap after the force margin.
- When identity query is unavailable and there is no verified identity, both graceful and force target sets are necessarily empty; in this case
  do not reserve a taskkill timeout with no corresponding command, retaining only the force margin and exit observation grace.
- As long as any verified target exists, the waiter's relative deadline retains the full taskkill budget. Temporarily shortening the boundary based on whether a Promise has settled at some moment is prohibited; but the transport's full-chain absolute deadline is still a hard cap, and time already consumed by a slow snapshot must not be replenished.
- `boundedExitObservationGraceMs` is only for absorbing delivery differences between the taskkill callback and the ChildProcess exit event,
  and must not evolve into an unconditional sleep.
- Identity recheck is still covered by the force budget, not an extra serial period.
- Before force, the root and each descendant in the initial ownership must be concurrently re-verified in a targeted manner within the same bounded window; only
  identities whose CreationDate still matches may enter the general `/F` target set. The sole exception is a root that has not entered
  `unverifiedRootOnly` and whose original managed `ChildProcess` still satisfies `exitCode/signalCode` both `null`,
  whose handle can send signals and confirms the PID is alive: when targeted re-verification is incomplete, `/T /F` may be executed on that root,
  but descendants must not be rediscovered or claimed along that PID. Failure of a single descendant's identity re-verification only skips that PID and must not block other
  verified targets from closing out.
- Multiple workspaces share the same relative deadline and close out in parallel; total waiting time must not grow with workspace count.
- The transport fixes at the cleanup start point a deadline of `cleanupStartedAt + 2,000 + 1,000 + 250 = 3,250 ms`,
  and passes it to the waiter. Even if the CIM snapshot and EOF have already exhausted the force window, the waiter can only use
  the remaining time of this deadline, so the full-chain hard cap remains 3,250 ms, below the 3,500 ms service-dispose phase of the desktop Host and server
  stdio lifecycle.

## Testability Boundary

The Windows taskkill runner is a process-layer dependency; the default implementation still uses async `execFile`. Tests may inject a runner
to control started, completed, failed, and hung timing, but injection must not bypass production PID identity verification.

Must cover:

- Do not report residuals early while graceful taskkill is incomplete;
- Still succeed when exit is 1-10 ms late after taskkill completes;
- A new root does not reuse a shared process table started before its own spawn;
- On PID reuse or identity query failure, do not send `/F` to unverified descendants or `unverifiedRootOnly`; the managed live root
  handle exception may only send root `/T /F` and cannot bring descendants into the explicit `/F` target set;
- When targeted CIM re-verification fails, the managed live root handle still triggers root-only `/F`, while unverified descendants are skipped;
- When the graceful flight hangs, force sends `/F` separately to the root and descendants still matching this time, and skips reused descendants;
- Return remaining PIDs when the deadline arrives and original-identity PIDs are still alive;
- When CIM snapshot time exceeds the force window, taskkill/exit observation must not reset the full-chain deadline backward;
- Multi-workspace taskkill concurrency;
- Workspace restart, App quit, and CUA Helper credential rotation reuse the same state machine.

## Diagnostics

Low-frequency cleanup logs should record taskkill started/completed/failed, identity verification results, force
skip reasons, exit observation, deadlines, and remaining PIDs. Logs must not contain prompts, tokens, or user
content.

## 2026-08-24 Verification Record

- `pixcodeAgentProcessManager.test.ts` passed 10 consecutive rounds under real-machine permissions: 360/360;
- Process terminator, stdio transport, and manager related test suites: 55 passed / 11 skipped;
- Deterministic cases cover taskkill flight, exit delay, accumulated deadlines, PID reuse, identity query failure, and
  shared process table freshness; among these, the unverified branch with no signal target does not reserve a taskkill timeout, while the unverified branch with verified
  descendants still retains the full timeout;
- After 10 consecutive runs, no test-type Node Agent orphans were found; temporary directories generated in this round were all deletable after process exit;
- `pnpm typecheck` and `pnpm lint` passed, with lint retaining 110 pre-existing warnings unrelated to this change;
- A restricted sandbox without permission to read `Win32_Process` enters unverified fail-closed by safety design; Windows
  real-machine process tree regression must run in a test environment with CIM read permission.

## 2026-08-25 Force Descendant Reclamation Verification Record

- Targeted identity re-verification/force timing for root and descendants passed 10 consecutive rounds: 160/160;
- Under real Windows permissions, process terminator, stdio transport, and Agent manager cleanup test suites:
  59 passed / 11 skipped;
- The descendant PID reuse case confirms: non-matching identities do not receive `/F`, other matching targets can still close out concurrently,
  and unconfirmed old identities continue to be reported fail-closed rather than misjudged as success.
