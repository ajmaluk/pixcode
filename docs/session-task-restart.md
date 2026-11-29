# Single-Task Restart and Lifecycle Recovery

## Goals and Boundaries

The task title menu's "Restart task" and the App local command `/reload` call the same session lifecycle restart. After releasing the current runtime instance, old publisher, and subscriptions, it reuses history-first recovery. It retains session identity, persisted history, session configuration, and frontend drafts, does not rebuild the workspace Agent, and does not automatically redo the previous instruction.

The CLI lifecycle owner manages runtime instances and in-flight operations; the Gateway manages publishers, projections, and subscriptions; the Host is responsible for scope routing; the UI stores only display and unsubmitted drafts. Multiple viewers share the same runtime instance. Independent workspaces, other sessions, and read-only subagent sessions are not implicitly started or restarted by this operation.

## Interfaces and State

The public interfaces remain getState / ensureReady / stop / restart. States are unloaded / starting / ready / stopping / faulted; errors are stored in lastError. ready means the instance can execute, not that it is idle or that a page snapshot has been applied. stop releases the instance and is separate from the stop-generation interface. Lifecycle queries do not start an instance, and a transport disconnect is not interpreted as unloaded.

Each session has only one lifecycle operation owner, and restart occupies the whole interval from shutdown to recovery; duplicate restarts merge, and ensureReady joins the current startup/restart. When restart is requested during initialization, it waits for the old initialization to end and safely wind down, prohibiting parallel creation of a second instance. faulted is the isolation state after release cannot be confirmed; it does not blindly repeat an already-failed close Promise and does not automatically escalate to a workspace restart.

Lifecycle notifications are independent of the publisher and pass complete state through the existing control connection. Instance generation and state version isolate late state; the Host routes by combining workspace/process identity. Publisher logEpoch, subscriptionId, and frame seq continue to carry publishing-chain identity and do not mix in lifecycle versions.

## Restart Sequence

```mermaid
sequenceDiagram
  participant UI as All viewing pages
  participant L as Lifecycle owner
  participant G as Gateway
  participant R as Runtime instance
  UI->>L: restart
  L->>L: Register operation, close execution admission
  L->>G: Invalidate old subscriptions, isolate old events
  G-->>UI: Session recovering
  L->>R: Cancel work and wait for necessary wind-down
  L->>G: Clean up old publisher and old recovery tasks
  L->>L: Old resource release complete
  UI->>G: New subscription
  G-->>UI: History snapshot, initializing
  L->>R: Restore new instance
  R-->>L: ready
  G-->>UI: Aligned state
```

History preparation must not wait for the entire restart; instance activation must not recursively enter the ensureReady it owns. A single history read is reused, and history is re-read only for history repair. The history first frame of a registered subscription enters the transport outbox first, then instance initialization executes; even with no subscribers, restart continues to completion without waiting for a client ACK. The CLI still needs to start in order to read history.

The Gateway directly uses the existing lifecycle implementation and adds no intermediate service. History preparation and instance activation are separate: the Gateway returns only reusable history data; the lifecycle owner directly performs activation without waiting for a Gateway activation callback. An ordinary cold open registers initialization before reading persisted information needed for startup, and a later ensureReady shares the same operation result. When restart waits for an existing initialization, it retains restart eligibility, and another stop cannot insert itself between old startup completion and restart start. Projection wind-down may observe the startup result, but the lifecycle cannot wait in reverse for that observer.

```mermaid
flowchart LR
  open[Cold open: history first frame] --> lifecycle[Existing lifecycle interface and implementation]
  api[ensureReady / restart] --> lifecycle
  lifecycle --> history[Reuse history preparation result]
  history --> activate[Instance initialization]
  activate --> projection[Projection alignment and publishing]
```

Old callbacks, old initialization results, old subscription ACKs, fragments, pagination results, and tool replies must be rejected by generation or original object identity. Cleanup cannot delete new objects. Final persistence and resource wind-down after stopping end before a new instance is created; projection waiters cannot block release.

## Execution and Input Semantics

- An active restart does not reuse automatic reclamation's "no viewer, no work" admission restriction; automatic reclamation still retains its original guard conditions.
- Current execution is interrupted; an active goal pauses; authorization/question waits end; background tasks and workflows belonging to the instance close through the owner.
- External tool side effects that have already occurred are not rolled back; execution is not replayed.
- The existing cold-recovery input contract is followed: unconsumed admitted/queued/guide inputs are explicitly settled as discarded and are not automatically replayed across restart. In-flight/pinned CommandInbox facts must not be directly discarded.
- Persisted history is retained; real business settlements during startup/shutdown may update activity facts and cannot fabricate a task creation time or session.removed.
- Model, mode, permissions, workspace identity, and additionalDirectories follow normal recovery sources and are not decided by a client subscribing first.

## Publishing and Frontend

After the old publisher is destroyed, a new one is created and obtains a new logEpoch; a new subscription uses a new subscriptionId and full snapshot. The old snapshot serves only as temporary readable content and is no longer used for execution. Execution opens only when the current valid snapshot, instance ready, and business gates are simultaneously satisfied.

Host/transport isolates old ownership, pending ACKs, fragments, and recovery requests by workspace + session; other sessions are unchanged. Reconnection after disconnect checks the current lifecycle and cannot rely solely on one broadcast. Desktop continuous and mobile replayable retain their original delivery semantics.

The UI retains drafts and allows reading loaded history and switching tasks; execution, uploads, and old interaction responses are temporarily prohibited. The first version redisplays history as on a normal open and does not promise to retain loaded pagination or exact scroll position. Initialization failure and snapshot failure each provide the correct retry; snapshot failure does not repeatedly restart an already normally running instance.

The task menu uses existing shared components, themes, and i18n. /reload belongs to AppSlashCommand and, like Plan, is executed directly by the application; it is not sent to the model, not queued, and generates no message. The three entry points share the restart action, with input handling specified separately:

- The title menu restarts directly, inserts or echoes no command, and does not change the draft.
- Selecting restart in the slash panel executes immediately, consumes only this search token, and retains the remaining body text, attachments, and additional context. They are not command parameters and do not limit whether the operation is visible. Failure is fed back through status/prompt and does not refill the prompt. Existing AppSlashCommand selection semantics are followed, and no new execution restriction is added because a search token cannot be cleaned up.
- When clicking send submits the plain text /reload, it is intercepted before the message-sending gate; only an independent command with no parameters, attachments, or additional context is accepted. When it does not conform, input is retained and no restart occurs. After success, only the command still belonging to this submission is cleaned up, without overwriting later edits.

A new-task draft with no session creates no session. Repeated clicks share the backend operation. Allowing the panel to coexist with a draft is an explicit product contract, replacing the previous rule that applied whole-input validation to menu selection as well.

## Failure and Recovery

Startup failure with successful cleanup: unloaded + error, retryable. Cleanup failure/timeout with resource release unconfirmable: faulted. A request timeout does not equal backend failure or cancellation; decide after querying, and do not automatically resend restart. When the instance is normal but snapshot recovery fails, only the publishing chain is recovered. The final manual exit for faulted is Agent process rebuild; under [shared CLI](shared-task-cli.md) it interrupts all tasks of that process, including other workspaces, and the confirmation copy must make the scope explicit. A single-task restart still does not rebuild the process.

Runtime fields are not stored in the database, so no schema migration is needed. When an old protocol capability is unsupported, it explicitly reports unsupported and does not fall back to a workspace restart.

## Acceptance Scope

CLI unit tests/protocol integration: restart mutual exclusion, restart during startup, work/queue settlement, failure isolation, history arriving first, completion with no observer, late events and complete new snapshot, and isolation between different sessions.
App E2E: title menu and /reload, restart while running, draft retention, continued sending after generation change, and other tasks remaining usable; mobile shared-host synchronization, failure and reconnection, and light/dark themes.
Review regression: block the real store's startup read, insert restart / ensureReady separately and then release, and check that operations end with no parallel instances; cover history opening first then explicit startup, stop races when old startup ends, and a history snapshot already returned while the instance is not ready. The desktop panel covers mouse/keyboard selection coexisting with body text and attachments; the mobile panel covers touch selection and body retention; the title entry and plain-text submission continue to be verified separately. Plan's original interaction is unchanged.
Use stable signals and controllable test barriers; do not use sleep to guarantee timing.

## Whole Shutdown of Owned Work (2026-10-28)

stop/restart shuts down foreground/background subagents owned by this session, their descendants, background Bash, both kinds of workflow, and auxiliary asynchronous work.
Background execution may detach from the current turn but cannot detach from the session. Independent forks and other tasks are unaffected, and shutdown does not traverse by historical parentSessionId.

Shutdown first prevents new startups and automatic wake-ups, cancels owned work, waits for execution and cleanup to complete, and then releases shared executors, MCP, and storage.
A task terminal state or workflow settlement does not represent cleanup completion. Shutdown failure follows the existing faulted contract and prevents a new instance.
Restart continues to use existing history-first loading, retains history and files, and does not replay stopped tasks; it adds no state or data migration.

For owner, concurrent admission, and real cleanup-wait contracts, see the [CLI lifecycle spec](../apps/pixcode-cli/docs/design/v2/session-runtime-lifecycle.md#the-entire-work-is-closed-2026-10-28).
For scenarios and verification evidence, see the [implementation plan](plans/session-task-restart-implementation.md#The overall work is closed for implementation 2026-10-28) and SLR06–08.

## Browser Release and Display Corrections (2026-10-29)

First enter stopping to prevent new work, then release old instance control resources; main session tabs are retained by default, and independent child-session temporary tabs
follow the closeTabs strategy. The Browser broker is the sole owner of connection records: after a normal execute validates ready/ownership,
it saves workspace routing, the actual tab owner, and browser id/generation with the connection. turnEnded, cancelRequest, and
closeSession use the already-validated old routing and no longer query the removed active runtime; new business continues to requireSession.
Shutdown waits for all target results; a rejection or ok:false must propagate, successful items are removed by record object identity, and failed items and child-session bindings are retained.
Old shutdown callbacks must not delete new records; no public generation, persisted schema, or second session state is added.

```text
Normal browser request → validate and record resource ownership → stopping/remove active instance
                                    → release control resources by old record → unloaded
```

The App slash menu uniformly displays /command names, and /reload uses the English description
"Reload the task runtime, preserving history and stopping current execution."; the task menu remains localized.
/plan likewise retains its command name, and execution semantics and the original description language are unchanged. Starting/stopping status copy is no longer shown above the input box,
and no replacement banner is added; execution restrictions while runtime is not ready, failure and recovery entries, and task-menu pending prompts continue to be retained.

Regression includes browser and independent child-session release after deactivation, cancelling in-flight requests, multi-target partial failure and retry, and old-record isolation;
desktop/mobile slash display and restart with no stage banner, as well as real browser tabs retained across instances and continuing to be usable.

## Browser control scope (release-confirmation refactor)

The sole owner of browser resources is Main's BrowserGuestManager; the Host only forwards and does not infer resource release from disconnects or ordinary command errors. Main creates a stable backend identity for a window, and Host rebuild reuses that identity. After a window is destroyed, the old generation retires; a new owner does not restore old Agent control.

When the CLI first uses a complete route, it creates a controlScopeId, first sends openScope, and sends business execute only after confirmation succeeds. Concurrent establishment of the same scope shares the result. An explicit scope admission rejected means nothing was registered and no business operation was executed, so this record may be removed; an unknown establishment result retains the record for releaseScope confirmation, and resource facts must not be inferred from backend_unavailable or sideEffect. Ordinary browser command results do not change scope ownership.

```text
runtime → broker (release responsibility) → Host (forwarding) → Main (resource facts)
openScope → confirm → execute* → stopping → releaseScope → confirm → unloaded
                               Late old request → closed scope rejects
```

A scope binds window/workspace/remote/session/clientMode/backend identity; different routes of the same session are registered separately and must not overwrite each other. On stop, release follows the already-validated route and does not query a session that has left the active table. Release first closes admission, then interrupts and waits for admitted commands, and finally releases control resources. A main task retains user-visible tabs, an independent child closes its own temporary tabs, and a child sharing a parent tab is released by the parent scope. releaseScope's released/absent is confirmed only by the resource owner, repeated release succeeds, and an unknown transport result retains responsibility.

The scope ID in a release record is bound to the runtime instance, and an old release cannot affect a new instance after restart. Main retains a minimal closed marker until the window owner exits; it does not forget shutdown facts by TTL. After window exit cleans up resources, that window's scopes are deleted and old identities must not be reused. Main-task visible-tab recovery does not restore a control scope; a new instance must claim again.

Parent-child cleanup is still orchestrated by the existing runtime/subagent/workflow owners; no broker subtree cleaner is added. An in-progress close is shared, successful resources are not redone, and a failed close flight allows the final owner to retry. Unconfirmable release still follows the existing faulted contract and cannot silently escalate to success.

The protocol uses the existing interaction/browserExecute channel, adding strictly validated openScope/releaseScope commands and controlScopeId. Old clients keep the original command path; a new CLI enables this only when the backend descriptor declares the controlScopes capability. A backend that does not declare the capability retains the conservative old cleanup contract and does not falsely report release. There is no session-history or database migration.

Regression must cover: establishment explicitly rejected, establishment response lost, release response lost, commands in flight before shutdown and late after shutdown, isolation between different instances/routes of the same session, Host rebuild reusing resource identity, child owner retry, and real desktop/mobile reload.

### Review Regression: Session Read-Only View and Establishment Retry

When the Host collects browser ambient before sending, it has no instance controlScopeId; its read-only list should aggregate controlled pages by the same
window/workspace/remote/session/clientMode/backend identity. A list, execution, cancellation, and release carrying a controlScopeId
still act only on the corresponding instance; the read-only view cannot be restored by relaxing the generic sameScope.
The meta.openTabIds returned by list must be consistent with its tabs. The Renderer continues to receive display events by tab/session.

When an openScope result is unknown, the original ID and release responsibility are retained, but a failed opening flight cannot become a permanent result.
The next business request idempotently retries with the same ID, concurrent requests share this flight, and after success the confirmed result is reused.
The close marker must precede any retry admission check: after shutdown starts, open must not be resent; after an existing opening completes it only releases,
and a late result must not trigger business execution or delete a later instance record. No automatic retry loop is opened, and error/timeout budgets are unchanged.

After installing a plugin, the Agent may request that the same instance restart when idle. Accepted inputs, pending interactions, active goals, and protocol wind-down take priority; after conditions are met, the restart path above is used. Manual restart still immediately cancels execution under the original semantics. See [Agent plugin discovery](plugins/agent-plugin-discovery.md).

## Startup Ownership and Real Shutdown Completion (2026-10-30)

The Host's current trusted attachment is the workspace source for an existing session's startup request. Ordinary subscribe, ensureReady, and restart
carry the same workspace reference; after a lifecycle operation is registered, persisted ownership is validated first, then the old instance is shut down. The current flight fixes
the workspace, and conflicting requests cannot merge; history preparation follows that reference and cannot have activation ownership changed by a subscriber that arrives first.
getState/stop still need only sessionId. Compatible old calls may recover from the persisted session; a new Host sends workspace-carrying startup commands only to a CLI declaring
the sessionLifecycleWorkspace capability and does not silently downgrade to a context-free restart for an old CLI.

The CLI uniformly validates in the existing persisted-ownership resolver. An independent owner's local path allows only lexical equivalence for the target operating system
(trailing separators, normalization forms), with no realpath, no change to the global workspaceKey, and no ignoring of an explicit remote identity.
A historical auxiliary child follows a verifiable parent chain to find an independent owner; explicit identity conflicts, deletion, missing parents, and cycles are still rejected.
A new child already inherits the workspace through an existing fix; this change reuses it and does not reimplement it.

```mermaid
sequenceDiagram
  participant H as Host attachment
  participant L as Lifecycle
  participant R as Runtime owner
  H->>L: ensureReady/restart(sessionId, workspace)
  L->>L: Register flight, validate ownership
  opt restart
    L->>R: stopping, close()
    Note over R: Wait for all owned work and resources to actually complete
    R-->>L: Completion or real failure
  end
  L->>R: Restore with the same workspace
  R-->>L: ready
```

app.close() caches the real close Promise and removes the single-session top-level six-second race. Request wait budgets still belong to the caller,
process exit budgets still belong to the process owner, and failure/timeout of underlying resource RPCs still means release is unconfirmed.
While real shutdown has not ended, stopping is retained; success enters unloaded; real failure enters faulted, retaining explicit process recovery.
Independent wind-down still executes after other steps fail; queue closure must wait for real work to complete, and goal-pause failure is still a necessary
business failure and cannot automatically continue. Logs retain the original cause by shutdown stage, avoiding recording only a summary error.

There is no database schema or old-field semantics change and no batch backfill. History compatibility executes on each read and does not write to the database through ordinary reads;
persistence continues to use the original fields and sole writer. Acceptance covers old-data opening, normal continued writing, old-version read/write, and reading again after upgrade;
during downgrade, old code may produce old defects again but must not destroy readability. Runtime workspace is not written back into the history directory.

### Startup Entry Points and Old WSL Compatibility Completion

create, fork, ordinary resume, and V4 cold recovery all register the actual workspace when entering the lifecycle.
A new entry point already occupies an unused sessionId and registers in create mode without querying a persisted record that does not yet exist;
recovery and fork validate existing persisted ownership before activation. Joining a registered operation must match the workspace.
When compatible with an old entry point without a workspace, a joiner with context must still validate its own ownership after the shared startup completes
and cannot skip validation because of a shared Promise; no second instance is started.

Old WSL NULL identity records reuse the original exact-shape recognition (a direct remote identity or the current cwd
concatenated identity). Precheck read-only parses the same identity/path; different users, different devices, or non-exact paths are still rejected.
Atomic repair still executes in the activation stage and re-reads to confirm; ordinary queries do not write to the database and add no schema or migration version.

When a shutdown stage exceeds 30 seconds, `session.resource_close.slow` is recorded only once, listing owners
or resources still waiting. The log does not terminate the Promise, change lifecycle state, or automatically restart the process. Capability queries are observation requests,
and a timeout cannot evict a connection carrying other tasks; an old CLI that does not support ownership-carrying startup still explicitly returns unsupported.

Activation precheck for an already-ready instance uses the same four-field contract as in-flight operations: workspaceKey, workspacePath,
workspaceIdentity, and remoteSessionId must be consistent. Replacing or deleting only an explicit identity must also be rejected before release;
it cannot rely on callers always updating key and identity together. After rejection, the original instance and generation are retained.
