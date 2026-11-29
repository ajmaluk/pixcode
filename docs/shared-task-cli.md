# Shared CLI for No-Project Workspaces

## Goals and Allocation Rules

This phase places local no-project execution workspaces into the same chat CLI. Project workspaces continue allocating by workspace; remote, plugin management, and MCP state probing remain independent. Long-term, the same selection entry can extend to all sessions. CLI process sharing does not change task cwd, configuration discovery, project ownership, dual-database persistence, or input queues.

Hosts are the sole owners of process selection and runtime ownership. Logical addresses remain `workspaceIdentity?.trim() || workspacePath`, without writing process-pool keys into business identities, cwd, or databases. All sessions in one workspace reuse the same runtime ownership; at first allocation, local workspaces without undeleted project roots/project-task associations enter the shared pool, while others retain standalone processes. Existing ownership for the same directory takes precedence, without enabling a second CLI for new tasks or organization-state changes. Task associations retained by soft-deleted projects remain valid; default task migration has cleared associations, and residual roots do not count as project ownership.

Allocated workspaces fix ownership while those processes live. Moving no-project tasks into projects, moving between projects, closing pages, stopping generation, and session stop/restart do not migrate CLIs. Project moves change only project_id, atomically adding tasks' original directories as roots when needed. One project may contain multiple runtime ownerships. After original CLIs confirm exit, revoke bindings and reallocate on next requests by reading current project facts, without persisting initial classifications.

```mermaid
flowchart LR
  A[Task or workspace request] --> B{Host has existing runtime ownership?}
  B -->|Yes| C[Reuse original CLI]
  B -->|No| D[Read current workspace project associations]
  D -->|Local no-project| E[Shared chat CLI]
  D -->|Project or remote| F[Workspace CLI]
  C --> G[Session independent execution]
  E --> G
  F --> G
```

## Communication and Lifecycle

- One physical CLI has one protocol client, request ID allocator, and message-listener set. Responses continue matching by request ID.
- Session messages register routing by session; workspace messages route by explicit workspace/topic. Reverse requests must also find actual workspaces; without provable ownership, reject without falling back to first-connection directories.
- Scheduled and idle tool list, create, update, delete, and pause requests likewise carry owning workspaces; empty business parameters in lists, automationIds, and bound-session fields cannot justify reusing first directories. New fields send only after successful capability negotiation.
- First creation, cold recovery, and subscriptions register session ownership before sending commands, ensuring first frames and initialization reverse requests route correctly. Derived sessions created by CLIs must explicitly carry workspaces or verifiable parent-chain ownership.
- Shared startup merges through the same process-start Promise; logical workspace release cannot cancel other workspaces' startup.
- Draft release only attempts closing that workspace's deferred sessions, without closing shared CLIs. Logical runtime ownership retains until process exit; page subscriptions still release through original subscription owners. Single-session restarts reuse session lifecycles without expanding to process restarts.
- Explicit process rebuilds and unrecoverable process faults invalidate all workspace connections, subscriptions, and pending work for those processes. Fault-recovery confirmations must explain that all shared tasks will be affected.
- Old process exits and old request completions cannot clean new-generation bindings. When process-tree release fails, do not establish second instances. Next-generation startup still follows existing initialization and history-first recovery paths, without replaying input.
- Desktop continuous and mobile replayable retain existing attachment, owner, sequence, and recovery semantics.

### Recovery After Cleanup Failure

`ownedProcesses` is the sole fact source for old process-tree ownership; `closing` registers only in-progress cleanup, removing corresponding Promises on both success and failure. Ordinary startup requests discovering retired but still-managed processes re-execute bounded cleanup once; concurrent requests share that result. Passive queries trigger no cleanup or startup. Cleanup failures continue retaining old ownership and bindings, without starting second trees based only on root-process exit. Release bindings only after whole trees confirm exit, then reread current project ownership; do not replay user input.

```mermaid
stateDiagram-v2
  Running --> Cleaning: Protocol fault or explicit release
  Cleaning --> PendingVerification: Residue or unverifiable
  PendingVerification --> Cleaning: Next active connection acquisition
  Cleaning --> Unallocated: Old tree confirmed exited
  Unallocated --> Running: Start by current project ownership
```

Windows physical CLIs establish standalone Job Objects before startup: creation attributes directly include suspended CLIs in Jobs, allowing execution and publishing availability only after Host takeover. Hosting failures abort startup, without degrading to PID-inferred process trees. Each physical CLI corresponds to one Job, with single-session lifecycles not terminating Jobs. Native process hosts hold non-inheritable Job control handles and monitor Hosts; unexpected Host or host exits trigger whole-group termination.

```text
Host admission → native host → include in Job at creation (suspended) → Host confirmation → resume execution
Close: EOF → 1800ms normal wind-down → TerminateJobObject → confirm active processes = 0
```

Job hosting is the sole ownership evidence for Windows cleanup. Cleanup no longer calls CIM/PowerShell/taskkill or rediscovers descendants by exit-observation times. Protocol invalidation, CLI root exit, and Job emptying report separately; release bindings only after confirming Job emptying and completing bounded host-exit diagnostics. Record root PIDs and host PIDs separately, with network collection and CLI lifecycles using real CLI PIDs. When native hosts exit abnormally without delivering empty, first wait for old hosts to exit, then verify by unique Job names; allow release only when Jobs do not exist or active members are zero, retaining ownership for next active-request retries on verification failure.

Native hosts and Hosts use independent control channels; stdio continues carrying only original App↔CLI protocols. No CLI business execution may occur before startup ready; cancellation or channel disconnection closes Jobs. Normal-close budgets fix from request initiation, with retries neither renewing nor shortening already-started normal wind-down windows. Host budget exhaustion returns only incomplete with ownership retained, without interpreting as cleanup success. When hosts disappear at control ends, use Job termination capabilities to close out, without depending on subsequent user requests.

macOS/Linux retain process-group and registered-member boundaries. Without database migrations, old instances close with Apps and new mechanisms take effect only at next startup. Nesting in third-party existing Jobs, Windows native hosting, and exit anomalies need on-device supplementary verification; container simulation and Wine runs do not equal Windows real devices. Process management cannot affect desktop continuous / mobile replayable input and subscription recovery rules.

Acceptance supplement: normal wind-down 1400–1500ms after EOF does not force-kill early; descendants created at startup remain Job-hosted; descendants after root exit still clean up; control-channel or Host disappearance triggers reclamation; PID reuse is not addressing basis; multiple instances exiting in parallel do not start PowerShell; startup cancellation leaves no suspended CLIs; hosting failures must not execute CLIs; repeated closes do not renew; shared recovery has only one generation, with standalone project and move ownership correct.

## Impact and Implementation Order

Change layers are commit-effect / recovery. Must inspect ProcessManager, AgentService message wiring, TaskService draft release/process rebuilds, Host project-fact injection, CLI initialization reverse requests, and global transport queueing. Task directories, project-move storage, CommandInbox, and single-session lifecycles retain original owners.

| User entry                            | Existing submission path                    | Checkpoints for this change                                  |
| ------------------------------------- | ------------------------------------------- | ------------------------------------------------------------ |
| Global new, prewarm, send             | Project.prepareSession → AgentService → CLI | Standalone directories, shared processes, concurrent startup |
| Open historical tasks, mobile viewing | V4 subscribe → same Host                    | First-frame ownership, recovery, continuous/replayable       |
| Stop, approve, restart tasks          | session commands/lifecycle                  | Affect only target sessions                                  |
| Drag into projects                    | Project.moveTask                            | cwd and active runtime ownership unchanged                   |
| Discard drafts                        | releaseWorkspacePreparation                 | Do not reclaim shared processes                              |
| Fault recovery                        | restartWorkspaceProcess                     | All associated workspaces change generation                  |

Implementation: first register cases and runtime regressions, then implement unified process selection; next change message routing, release/generation changes, and recovery copy; finally perform type, lint, architecture, CLI, and desktop/mobile verification. New modules use controlled contracts. Without available codegraph, call relations rely on precise symbols and text search; architecture services/session are currently legacy, and gate passes do not prove runtime semantics.

## Acceptance Scenarios

| ID      | Setup and operation                                                   | Required assertions                                                                                   |
| ------- | --------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------- |
| STCLI01 | Two standalone-directory no-project tasks concurrently start and send | Same PID; directories, replies, and states each correct                                               |
| STCLI02 | A works, create and discard draft B                                   | A's PID, subscriptions, and execution unchanged                                                       |
| STCLI03 | A and B share a CLI, stop/restart A                                   | B continues working; A uses same PID, new session generation                                          |
| STCLI04 | A moves into a project, continues sending, then fully restarts CLI    | PID unchanged while alive; next allocation follows current workspace associations                     |
| STCLI05 | Shared process exits/explicit recovery                                | All associated tasks' old subscriptions invalidate; recovery has no duplicate input or late pollution |
| STCLI06 | Project workspaces, remote, and shared tasks coexist                  | Project/remote isolation; workspace identities and cwd do not cross                                   |
| STCLI07 | Mobile and desktop view two shared tasks                              | Same runtime; mobile reconnection recovers only corresponding subscriptions                           |

For verification evidence and uncovered boundaries, see [Coverage Matrix](testing/conversation-session-e2e-coverage-matrix.md#coverage-caliber-correction). Candidate cases remain pending; passing real runs does not mean manual promotion. Project→no-project has no existing product entry and adds none; deleting projects still retains task ownership. Themes and locales produce no different process rules, verifying only shared UI involving recovery notices.

## Protocol Constraints for Shared Connections

Host/CLI negotiate sessionWorkspaceRouting through runtime/capabilities. After negotiation, initialization preference and subagent configuration reverse requests carry actual workspaces; old Hosts receive no new fields. Shared CLIs must support this capability, otherwise explicitly reject execution. V4 commands, subscriptions, and command queries manage concurrency by session owners, no longer blocked by other sessions' long requests; single-session CommandInbox ordering and ACK contracts remain unchanged.
