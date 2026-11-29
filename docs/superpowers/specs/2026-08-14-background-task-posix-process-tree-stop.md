# Background Task POSIX Process Tree Stop

## Status

- Date: 2026-08-14
- Status: accepted
- Type: bugfix

## Problem

`NodeExecutionAdapter` Yes. POSIX Top `detached: true` Starts the entry. The old stop logic is only directed at `-rootPid` Corresponding Process Group Sending `SIGTERM`, and send it back to the same process group after 750 ms `SIGKILL`.

Bash job control, pipeline,`xargs -P` or PTY It'll still belong to root PPID The process of the tree of the next generation is different. PGID. These generations will not follow when the signals are sent only by the root process. `TaskStop` Or the session closes together.

## Conduct contract

This time only happens. POSIX Bash process-tree Stop, do not change the behaviour of Windows, TaskStop, UI, background nonification, dektop nonuous or webremote capable.

```text
cancel / close
      |
      +--> Read once asynchronously `ps -A -o pid= -o ppid=` (wait up to 500ms)
      |          |
      | +--> SIGTERM root process group; degrades to root PID on failure
      | +--> SIGTERM Passed PPID descendants in this snapshot
      |
      +--> Fixed wait 1500ms
                 |
                 +--> SIGKILL root process group (best effort)
                 +--> Read `ps` again, and then SIGKILL the passed descendants that are still hanging under root.
```

It is necessary to satisfy:

1. Every time. process-tree Signal is first used for independent, up to 500 ms `ps` Quick-calculation transmission. PPID Future generations.
2. Each time, the root process group signals; Back to root when group signals fail PID; The same signal was then sent to future generations on a case-by-case basis.
3. First Round `SIGTERM` Do not block stop ACK;1500 ms, then unconditionally. `SIGKILL` Escalation, exit without prior rotation.
4. \_Other Organiser PPID Quickshot, no memory of the first generation, no reading of the start-up time, no increase. PID Check.
5. `ps` Failed to start, miss or timeout by descendant group, root process group/root PID Fallback continues.
6. Single instance with stop ACK Waiting unobserved; Aquater shutdown awaits 1,500 ms registration timer and upgrade rounds. PPID Quickshots/signs are sent, and their cleaning handles are used to keep them alive. 2026-09-08 Add: Bash cannot rely on Pipe after writing, nor can it be assumed that a separate await Promise would prevent Node from withdrawing.
7. Windows Keep Existing `taskkill /T /F` Path.
8. The contract only applies `command.shellProfile === "posix-bash"` Bash exposition. Universal shell, argv, hook and custom command rollout to continue existing POSIX Process group stop strategy: Send it to root process group immediately `SIGTERM`, 750ms later sent only when the process group is still alive `SIGKILL`; Do not list any of these executiones. PPID (b) Future generations or registration.
9. 2026-09-08 Current Bash Intangible Contract: Root automatically exits and settles, no longer enters foreground pipe dry, and does not voluntarily clean up future generations. Bash process-tree Stop by asking cancel, daapter close, abort/timeout and output path triggers; This shutdown sure fixes not to restore historical dry behavior.

## Known Borders

The following boundary is intended to be retained and is not additionally enhanced this time:

- First Round TERM And then it's already reparent and ignored. TERM & Cross PGID The next generation won't be there for the second time. PPID Rapids, it's possible to survive.
- Quickshots and a roundup. PID There's no signal between them. PID/start-time Check.
- No new cgroups, system scope, Windows Job Object, extra process ownership or new stop surface.

## Authentication

- POSIX Real Process Test: Background Bash creates independence by job control PGID It's a popular worker; Stop after launcher and worker both exited, and the port was closed.
- POSIX Real Process Test: create independent PGID worker; Undo stop only the original process group, worker remains alive and tested for self-cleaning, proving that the Bash Killer strategy has not spread to the General Exchange Port caller.
- (a) Current Bash Direct Return: root exits automatically and settlement takes place, and future generations can still write documents and end them with testing; No more historical demands. Universal argv/Hook The pipe drain and the stop strategy continue to be retained.
- Independent Node process returns: abort, close, backstage Stop, timeout, unput term calls after close, ignore TERM The same group working must be terminated, and Node finished close before exit, cannot rely on the test frame IPC Keep it safe.
- Controlled clock returns: 1,500 ms timer due, butdown still has to wait for a walk SIGKILL Checklist and signal transmission complete.
- Inheritance of a common group of descendants, universal execution, pipe / foreground dry, daapter close and Windows tree-kill The test continues.
- `pnpm typecheck` and `pnpm lint` It must be adopted.
