#Session runtime life cycle

This specification unifies the management of running instances of a single session in app-server. Persistent sessions, messages, execution state, goals, CommandInbox and subscription projections continue to be managed by their respective owners. Releasing an instance does not delete the session; it cancels executions owned by the instance, but does not replace the "stop building" interface and its product semantics.

## Status and unique writer

The CLI's SessionLifecycleController is the only writer of each session life cycle. Host/UI can only query and initiate operations. It does not persist the life cycle and does not need to time out or guess whether the registry is ready. The state is saved within the current Agent process.

| Status | Meaning |
| -------- | -------------------------------------------------------------- |
| unloaded | There is no running instance and no residual resources that prevent safe boot |
| starting | Creating or restoring an instance; cannot receive execution |
| ready | The instance is available; does not mean execution is idle, nor does it guarantee that a client's history projection has been completed |
| stopping | Admission closed, instance released |
| faulted | The release failed or the safe release cannot be confirmed, and the current instance stops serving; creation of a replacement instance is prohibited |

```mermaid
stateDiagram-v2
  unloaded --> starting: ensureReady
  starting --> ready: initialization successful
  starting --> stopping: Initialization failed, clean up some instances
  ready --> stopping: stop / restart
  stopping --> unloaded: released successfully
  stopping --> faulted: Unable to confirm release
```

restart holds ownership of the same operation, spanning stopping → unloaded → starting → ready; unloaded in the middle cannot be preempted by another call.

## Query and change interface

```ts
interface SessionLifecycle {
  getState(sessionId: string): Promise<SessionLifecycleSnapshot>;
  ensureReady(sessionId: string): Promise<void>;
  stop(sessionId: string): Promise<void>;
  restart(sessionId: string): Promise<void>;
}
```

snapshot contains sessionId, state, generation, revision and lastError (operation, code, message). Error cause The status enumeration is not expanded. The query has no side effects such as activation, recycling, and clearing errors; non-existent or soft-deleted sessions return errors. Failure to connect to the Agent is a transport error and cannot be interpreted as unloaded. Successful return indicates that the target state has been reached, and receipt of the shutdown request does not mean successful release.

The protocol methods are `session/lifecycle/getState`, `session/lifecycle/ensureReady`, `session/lifecycle/stop` and
`session/lifecycle/restart`. Parameters share strict schema `{ sessionId }`; query returns snapshot, change returns successfully
`{ completed: true }`. The client has been called by `PixCodeProtocolClient.sessionLifecycle` of the connected workspace,
The query is processed as observation and does not participate in business idle renewal or watchdog. The four requests do not enter the transport layer ordinary serial queue,
Mutual exclusion of the same session is determined by the life cycle owner, and different sessions do not block each other due to long requests.
A single session change timeout only returns the request timeout and does not trigger the client's workspace watchdog; the timeout does not cancel the backend.
The operation or representation has been released, and the caller can continue to query. Changes are still counted as business-in-progress requests and cannot be disguised as read-only observations.

ensureReady only restores existing sessions, succeeds directly when ready, and shares the results when starting. Product create/fork uses internal initialization entries and still abides by their own existence and persistence rules; there is no new synonymous start interface. stop releases the instance and retains the history; unloaded is idempotent. The previous error is cleared only when a new operation is started.

## Concurrency and access

| Operations in transit | New requests | Behavior |
| ----------- | --------------------- | ---------------------------------------------- |
| ensureReady | ensureReady | share results |
| stop | stop | share results |
| restart | restart / ensureReady | shared restart results |
| stop | ensureReady | Wait for stop to start after success; failure propagation |
| ensureReady | stop | conflict, no implicit deinitialization |
| ensureReady | restart | Merge restart requests, release and restart after initializing safety closing |
| restart     | stop                  | conflict                                       |
| stop        | restart               | conflict                                       |

Each session is coordinated independently. Status and in-progress operations are registered before the first await. Old instance events must be unsubscribed upon release; asynchronous cleanup must not delete subsequent instances. ensureReady does not provide long-term keepalive guarantees; protocol operations continue to hold existing operation leases, and the automatic recycling policy continues to respect work, subscriptions, interactions, and queue pins.

Cold open uses the same life cycle initialization entry, and the registration must be earlier than the asynchronous persistent read before startup. Gateway provides historical data and projection, and does not create new instance activation completion callbacks; explicit ensureReady can reuse existing historical openings, but the instance must be directly activated by the life cycle owner. Historical projection observes instance results, and the owner does not wait for its own observers. restart has reserved operation qualifications while waiting for existing initialization, and stop must not preempt the Promise callback window when the old initialization is completed.

Active stop/restart does not inherit the busy/subscriber limit of automatic recycling. Close execution access, pause the active goal, cancel the current execution and release the associated resources; wait for the old execution and old hydration to actually end before cleaning up the publisher and CommandInbox. The input edge cold recovery rules are not executed and are not automatically replayed. Resident pools continue to retain their original TTL/LRU protection.

Lifecycle changes are published through independent `session/lifecycle/changed` notifications, and the version is only monotonically incremented within the current CLI process. The App will query and reconcile after listening. When stopping, the subscription of the current session will be invalidated. When starting, the history-first subscription will be used again. Instance ready and new projection applied are two completion conditions. For detailed interactions, queue boundaries and acceptance, see [Single-task restart specifications](../../../../../docs/session-task-restart.md). Existing conditional shutdown, soft deletion and process exit are still released through internal entry reuse resources.

## Errors and recovery

Startup fails and some instances are cleaned up successfully: return to unloaded, retain startup errors, and allow ensureReady again. Preflight failed: no release started, no unsubscription, no state change. Key resource release fails or times out: Enter faulted and save the error; timeout does not mean it has been released. Independent resources are still all attempted to be cleaned, and the remaining resources cannot be skipped due to one failure.

Only retries are implemented for idempotent resource releases: resource cleanup fails at the end of normal execution to retain specific resources, and then attempts to release when the final owner is closed; execution or final state writing is not replayed. Only warnings are logged for failures of non-critical resources such as diagnostics/telemetry. Under faulted, ensureReady, stop, and restart return recoveryRequired, and the cache Promise will not be closed repeatedly, nor will new instances be created. The final exit is for the user to explicitly trigger the reconstruction of the existing workspace Agent process, which affects the entire workspace; the single session interface is not automatically upgraded to process restart.

## Existing link migration

```mermaid
flowchart LR
  create[create / fork / resume] --> owner[SessionLifecycleController]
  pool[resident pool: TTL / LRU / lease] --> owner
  api[status query / ensureReady / stop / restart] --> owner
  close[Conditional close/delete/process exit] --> owner
  owner --> runtime [original app initialization and resource release]
  runtime --> projection[V4 projection and runtimeInitialization]
```

Resident pool retention policy and lease, lifecycle errors cannot be converted to safe start by the pool's log processing. runtimeInitialization is reserved as a compatible representation of historical projections and initialization progress; it is not a second writer in the backend lifecycle. The process-level resource owner continues to collect the final resource boundaries of the unregistered or temporary workspace app, which is responsible for the overall shutdown.

Existing ready instances go through the same life cycle release entry when the process exits; unfinished initialization is handled by the process resource owner
Close access and clean up, and check again whether the process is still in service before initialization is completed to prevent ready from being released after exit. cold recovery coordinator
The runtime activation flight is no longer held separately; the gateway's READY/hydration flight only manages the projected water level.

## Acceptance

- Query is not activated; missing/deleted does not return unloaded; ready is separated from running idle.
- Concurrent startup only creates one instance; startup during shutdown waits for the actual shutdown to complete; restart has no intermediate preemption.
- Multiple sessions do not block each other; conflicting operations have no side effects.
- If the startup fails to clean up, you can try again; if the cleanup fails, it will enter faulted; if it is completed late, faulted cannot be released.
- Automatic recycling, conditional shutdown, recovery, create/fork and delete still maintain persistent history and sessions-index semantics.
- Critical resource errors and timeouts are observable; all independent resources are still closed.
- The original cold recovery, desktop continuous, mobile replayable, job/queue/subscription protection use cases continue to pass.

## Protocol constraints for shared connections

Host/CLI negotiates sessionWorkspaceRouting via runtime/capabilities. After negotiation, the initialization preference and sub-agent configuration reverse request carries the actual workspace; the old Host does not accept the new fields. The shared CLI must support this capability, otherwise execution is explicitly denied. V4 commands, subscriptions, and command queries are concurrency managed by the session owner and are no longer blocked by long requests from another session; the order and ACK contract of a single session CommandInbox remain unchanged.

## The entire work is closed (2026-10-28)

The shutdown scope of active stop/restart includes the current execution, all foreground/background subagents (including transfer to the background and SendMessage re-execution),
Its descendants, the backend Bash, the old script Workflow, the engine and actors for the new dynamic workflow, and the runtime assist asynchronous work.
The background only leaves the current turn, not the session it belongs to; the historical parentSessionId is not used to traverse and close independent forks or other tasks.

A successful return from `App.close()` must indicate completion of the associated execution, necessary persistence, and resource cleanup. Cancel signal, task terminal status,
Neither workflow run settlement nor workflow run settlement can alone be used as the basis for closing. No lifecycle state, global task manager, or persistent replicas are added.
Each existing owner holds its own cancellation and completion handle; startup must be registered before the first await, and turning off synchronization prohibits new startup/resumption.

```mermaid
flowchart TD
  admission [forbid new jobs and automatic wake-up] --> cancel [send cancellation to all jobs]
  cancel --> drain [waiting for execution and subtask cleanup to complete]
  drain --> resources [Complete writing and release resources for this task]
  resources --> unloaded[confirm unloaded]
  unloaded --> restore[restart along the existing history-first restore]
```

Cancel broadcast-then-wait; shared executors, MCPs, and storage must be left until the borrower closes. Executor cancellation cannot be caused by waiting for a borrower
It can never be reached. Each owner's close is idempotent; normal execution failure and cleanup failure are handled separately, cleanup failure or completion cannot be confirmed
Block new instances along existing faulted contracts. Timeout of the resource itself indicates that the release has not been confirmed; the caller's waiting timeout does not change the life cycle. Automatic resumption, notification wake-up, etc. will not be accepted during the shutdown period.
New permissions await or new subtasks. Preserve messages, workflow journal, and existing file results without replaying old input or resuming stopped work.

Ordinary subagent must wait for the execution of the underlying child and the asynchronous final state writing; it cannot just wait for the early return of the abort guard.
Dynamic workflow retains the existing synchronous dispose and amend silent query semantics, and additionally provides waitable resource closing results, covering the existing
terminal but still finishing run. The old script Workflow unified management tool entrance and direct run/resume not only wait for the script to exit, but also
Wait for dispatched child activities; do not mistake script process exit as agent end.

After closing, the subtask view restores the real final state through the existing history/snapshot; desktop continuous and mobile phone replayable share backend facts.
Stopping a build and canceling a single background task retains the original scope. There are no database schema changes and no new data migration.

## Close contract closing (review revision)

Execution results, work in progress, and unreleased resources are managed by the original owner respectively. Historical execution failures cannot become permanent shutdown errors;
A successful shutdown means that the access has been closed, the associated execution and persistence have been completed, and the resources or borrowing rights have been released, not that all work has been successful.
No global managers, lifecycle states, or persistence fields are added.

- Runtime releases shutdown signal uniformly, and auxiliary work such as title (including goal title) and MCP responds to cancellation; the writing that has been started must be completed.
  The residency ledger is still the only in-flight work fact; cancellation is the responsibility of the owner of the work, and the early return of the abort guard is not treated as a drain.
- The child is registered immediately after creation, and the end is entered even if recovery/persistence fails. The results of normal execution are not overwritten by cleanup exceptions; they are allowed after normal completion.
  Existing background work ends naturally, and the runtime is released and removed from owner. Active shutdown immediately stops these background tasks.
  If the resource release fails, the child handle is retained, and the idempotent release is retried when the owner is finally closed; the irremovable historical cleanup error array is not saved.
- MCP pool entry has the signal of physical connection; session lease only has its own wait and call. Cancel one waiter without canceling others
  The shared connection of the session; lease close prohibits new admission and ends its waiting. Late results cannot revive the lease. final session isolation
  The lease is closed waiting for the actual resource to be closed; the workspace shared connection is still managed by the connection pool.
- App retains an actual shutdown chain. All owners receive the shutdown request first, then wait for actual completion, and then release dependencies and stores.
  The caller's bounded wait is separated from the actual shutdown chain; the request wait timeout does not change stopping, does not skip drain, and does not close the store early.
  It ends normally if it actually succeeds; it enters faulted only when the resource itself fails to close. Permanently unresponsive stopped work along with explicit process resume exit processing.

```mermaid
sequenceDiagram
  participant L as life cycle
  participant A as App
  participant O as Runtime / Workflow owners
  participant R as resources and storage
  L->>A: close
  A->>O: Close admission and request stop (parallel)
  O-->>A: The execution and writing are actually completed
  A->>R: Release resources and borrowing rights, and finally close storage
  R-->>A: Release completed
  A-->>L: actual completion; the caller waits for timeout and does not terminate this Promise
```

Acceptance coverage title cancellation, MCP double lease isolation/late connection, cleanup retry of successful subagent, natural background end recycling,
Initialization failure recycling, three types of child owners, storage keep-alive and actual completion during slow shutdown, and desktop/mobile original restart contract.

### Browser controlled resource release (2026-10-29)

BrowserControl closeSession releases the control relationship, and the main session does not destroy the web page by default. Stopping admission is separate from clearing eligibility:
Normally request to register the verified workspace/tab owner/browser generation route; close, tail and cancel the reuse of the route.
Does not rely on session records removed after stopping. After all targets are settled, the check fails and the successful items are deleted according to the object identity.
The failed item is bound to the sub-session and is reserved for the owner to finish; new business still requiresSession, and the life cycle state and concurrency contract remain unchanged.

### Browser control scope release confirmation

The new backend declares the contract via descriptor metadata.controlScopes=1. broker before executing for the first time
Establish a scope with a new controlScopeId, explicitly deny revocable responsibilities, and unknown responses must retain responsibilities;
releaseScope's released/absent is Main owner's confirmation and is not inferred from ordinary error codes or sideEffect.
The backend identity is held by Main on a window-by-window basis, and does not change when Host is reconnected. Scope closure first rejects new commands,
Then wait for the controlled request, recording and CDP to end; the closed barrier is retained until the window owner exits, and late requests are rejected.
The parent-child owners only cache ongoing or successful shutdowns, and specific release failures allow the final owner to try again;
After the entire app enters faulted, it will still be processed according to the original recovery contract, and execution or final events will not be replayed.
Full routing, window/instance isolation, compatibility and validation are found in the Browser control scope of `docs/session-task-restart.md`.

## Startup context and shutdown completion revision (2026-10-30)

ensureReady/restart accepts an optional workspace; new calls to Host must carry trusted attachments through capability negotiation.
No context only keeps old calls compatible. The initialize of ordinary cold recovery also registers the same workspace to avoid conflicting requests.
Share another owned startup. restart first verifies ownership and then releases it within the same operation. It cannot be split into ensureReady + restart.
The history of the Gateway is prepared to transparently transmit the same reference; the instance ownership is verified by CLI persistent owner resolution and Host attachment.

Turning off Promise only expresses true completion, and a single session no longer uses a six-second wait budget to replace resource facts. The resource itself RPC's
The force termination budget remains unchanged on failure and process exit. Errors must retain stage and original cause; required goal/queue closure failure
The next instance is still blocked, and dependency-free cleanup is not skipped due to previous failures. No new state, background retryers, or database migrations are required.

For the complete cross-terminal and upgrade/downgrade contract, see [Task Restart Specifications](../../../../../docs/session-task-restart.md#startup-ownership-and-real-shutdown-completion-2026-10-30).

### Entry attribution and compatibility preflight completion

The create mode of internal initialize is only used for creation entries that have occupied new IDs; fork and resume use the default recovery mode.
The four entrances (create, fork, normal resume, V4 cold recovery) are all registered in the workspace. Registered flight rejects conflict;
When compatible with the old contextless flight, participants will verify their workspace after completion and will not activate it again.
Old WSL NULL identity records reuse the original precise identification rules during preflight, and only read the equivalent identity/path;
During the activation phase, the original Atom still repairs the disk and re-reads it for confirmation. Slow shutdown for 30 seconds only records the currently unfinished resources and keeps the real wait.
