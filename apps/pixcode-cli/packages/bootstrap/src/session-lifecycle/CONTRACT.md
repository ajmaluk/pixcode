#Session life cycle owner

Only has the life cycle and in-flight operations of the running instance. For the public interface, see contract.ts; for product semantics, see
[Lifecycle Specification](../../../../docs/design/v2/session-runtime-lifecycle.md).

The host provides existence reading, initialization, synchronization stop preflight, resource release and status observation. The module does not access the database,
Network, timer, or protocol gateway. Each session is coordinated independently; restarts cover the entire shutdown and recovery interval.
initialize/dispose is an internal interface for the existing creation, fork, and release entries of assembly layer migration, and is not open to clients.
The caller retains the operation lease to ensure that business commands after initialization are not preempted by capacity reclamation.

faulted isolates the current instance; subsequent calls cannot reinitialize or blindly retry release. Process reconstruction is the upper-level exit.

Start input with optional workspace, flight fixes this context; Host verification occurs before restart is released.
close Promise expresses true completion, and the wait timeout is managed by the caller. For status and interface upgrade compatibility, see the main specifications.

All internal initialization entries are registered in the workspace; only new entries use create mode, skipping recovery verification that does not yet have persistent records.
Joiners started without context still verify ownership after completion and do not replace verification with shared results.
