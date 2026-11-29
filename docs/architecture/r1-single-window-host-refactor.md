# R1 Window-Level Single Host Process Refactor Specification

## 1. Status and Scope

- Status: in implementation
- Phase: remote architecture refactor R1
- Release method: single-version atomic switch, without retaining old and new dual architectures
- Core goal: each `BrowserWindow` has only one window-scoped Local Host, which uniformly hosts local services, remote connections, window-level task projections, and all client attachments
- Explicitly excluded: standalone Server CLI, `sourceServerId`, Connection Profiles, Transport Adapters, new remote wire contracts, and cross-remote Grouped capability, left respectively to R2/R3/R4

This document is R1's implementation specification. Current Web remote-control facts still follow the architecture, real-time sync, and task command queue documents under `docs/web-remote-control/`; after this specification is completed, those fact documents will be updated in sync.

## 2. Decisions

| Decision                  | R1 conclusion                                                                                                                               |
| ------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------- |
| Host aggregation boundary | The Host holds workspace/task membership, online/running/waiting facts, and list write routing; the Renderer holds only display preferences |
| Process boundary          | One Local Host per window; UI, mobile, and Bots no longer create independent Remote Hosts                                                   |
| Port topology             | The same Local Host exposes a base port and multiple remote-scoped ports simultaneously                                                     |
| Connection entry          | Retain `IPlatformService -> Main`; Main only thinly forwards requests, status events, and MessagePorts                                      |
| Remote Host merging       | Merge all Desktop Remote Hosts created by UI, mobile, and Bots                                                                              |
| Projection persistence    | `ControllerProjection` resides only in memory and can be rebuilt from sources, with no added database                                       |
| Remote protocol           | Do not modify the existing SSH/WSL/Docker/Server pixcode-server service channel                                                             |
| List write routing        | Cross-workspace list operations are routed by the Controller; after entering a workspace/conversation, scoped facades continue to be used   |
| Realtime Host identity    | One `hostId` per window, routing internally by `workspaceKey + taskId`                                                                      |
| `remoteSessionId`         | Allocated and managed by the Local Host; Main saves only asynchronous request correlation information                                       |
| Disconnected lists        | Retain the last trusted task projection and mark it offline; writes and local fallback are forbidden; atomically replace after reconnection |
| Rollout and rollback      | Desktop version rollout; roll back to the old Desktop version, without database or remote protocol migrations                               |

Existing invariants:

- The lifecycles of the SSH online window cache, WSL TTL/task protection, and Docker/Server dedicated sessions are unchanged;
  only when SSH's last pending waiter actively cancels may a not-yet-ready connecting entry be retired and its exclusive initialization aborted.
- Identity isolation uniformly uses `workspaceKey = workspaceIdentity?.trim() || workspacePath`; path IO continues to use `workspacePath`.
- Desktop `continuous` and mobile Web `replayable` queues, seqs, gaps, and recovery boundaries are isolated from each other.
- Main and the relay hold no business state such as sessions/tasks, streams, queues, or snapshots.
- Passive task-list observers must not start or reconnect remote runtimes.
- Grouped covers only local workspaces; R1 does not add remote tasks to local groups.

## 3. Process and Responsibility Model

Before the refactor:

```text
Renderer ─┬─ base port ────> Local Host ─────────> Local CLI
          ├─ remote port ──> SSH Remote Host ────> pixcode-server
          ├─ remote port ──> WSL Remote Host ────> pixcode-server
          └─ remote port ──> Docker/Server Host ─> remote service

Mobile -> relay/Main -> Local Host or independent Remote Host
Bot ---------------------> temporary Remote Host
```

R1:

```text
Renderer ───────────────────┐
Mobile -> relay/Main ───────┼─> WindowHostRuntime (the window's sole Local Host PID)
Bot/background entries ────────────────┘       │
                                    ├─ LocalSource -> Local CLI
                                    ├─ RemoteConnectionRegistry
                                    │    ├─ SSH pooled connection
                                    │    ├─ WSL pooled connection
                                    │    └─ Docker/Server logical connection
                                    ├─ ControllerProjection
                                    └─ AttachmentRegistry
                                         ├─ desktop-continuous
                                         └─ web-remote-replayable
```

Main remains responsible for creating/destroying windows and Host processes, native APIs, MessageChannel establishment, and message forwarding, but no longer owns remote connection pools, logical sessions, task projections, or running task state. Window closure and App exit wait only for the sole Local Host; remote resources are released by the Host within bounded time.

## 4. Host State Hierarchy

```text
WindowHostRuntime
├─ LocalSource
├─ RemoteConnectionRegistry
│  ├─ ConnectionEntry
│  │  ├─ redacted target
│  │  ├─ connection / service collection
│  │  ├─ readiness / lifecycle / generation
│  │  └─ logical remote sessions
│  └─ workspaceKey -> connection / session route
├─ ControllerProjection
│  ├─ workspace / connection facts
│  ├─ task-index membership / metadata
│  ├─ sessions-index live overlay
│  └─ offline snapshot retention
└─ AttachmentRegistry
   ├─ attachmentId
   ├─ trusted clientMode
   ├─ local / remote scope
   └─ independent subscription / seq / backpressure / dispose
```

Connection states:

```text
absent -> connecting -> online -> closing -> absent
                |          |
                v          v
             failed     disconnected
                              |
                              v
                         reconnecting
```

`reconnecting` indicates only existing history recovery or explicit user reconnection; R1 adds no background automatic retry policy. Connection cancellation, late completion, and repeated dispose must be idempotent; asynchronous results from old generations must not overwrite new connections.

SSH pending cancellation fixedly uses the following boundaries:

```text
SSH connecting entry
        |
        +-- other waiters remain ------> retain the entry / backend without interrupting the shared connection
        |
        +-- last waiter cancels ------> retire the entry by object identity -> abort the exclusive backend/deploy
                                              |
                                              +-> new requests for the same target create a new entry / use new credentials

WSL / Docker / Server pending cancel --------> retain existing transport lifecycles without triggering underlying aborts
SSH online cache cancel ----------------------> retain the window cache without destroying online connections
```

SSH remote owner staging may already have been created during cancellation. Once an old backend enters the dispose barrier, it must not reconnect for cleanup
; the next SSH deployment using a new backend executes a best-effort janitor before writing, deleting only PixCode's own
UUID-staging-named items older than 24 hours. The current owner, formal paths, and WSL/Docker/Server staging are all outside this
cleanup boundary.

On remote disconnection:

```text
online snapshot
      |
      v disconnect
offline frozen snapshot --x mutation / local fallback
      |
      v reconnect + source snapshot
atomic replacement -> online snapshot
```

- Logical sessions' most recent trusted task projections are retained and marked `sourceAvailability=offline`.
- Conversation/file/git/terminal and all write operations fail immediately, without falling back to local services.
- Memory projections are cleaned up after the user closes the corresponding tab/history scope.
- App restarts do not restore this memory snapshot, continuing to follow the existing semantics of remote histories waiting for user reconnection.

## 5. Main and Host Control Protocol

Control messages use strict runtime schemas; all asynchronous requests carry `requestId`:

- `ConnectRemoteWorkspace`
- `CancelRemoteWorkspaceConnect`
- `BindRemoteWorkspaceContext`
- `DisposeRemoteWorkspaceSession`
- `AttachServicePort`
- `RemoteWorkspaceConnectionLog`
- `RemoteWorkspaceConnected`
- `RemoteWorkspaceConnectFailed`
- `RemoteWorkspaceClosed`

The Local Host allocates `remoteSessionId` during the connection flow and returns a descriptor. Main correlates callers only by `windowId + requestId` and forwards completion/failure/closure events after receiving them, without using `remoteSessionId` to build connection pools or business lifecycles.

Remote connection progress is reported structurally by the Local Host through `RemoteWorkspaceConnectionLog`, containing at least `requestId`, `level`, and `message`. Main forwards logs only to the renderer corresponding to that `windowId + requestId`; it must no longer guess ownership from Host process labels or stdout lacking request context. Thus, when the same window Host connects to multiple remote targets concurrently, logs do not bleed into other connection dialogs.

Attachment scope:

```ts
type WindowHostAttachmentScope =
  | { kind: "local" }
  | {
      kind: "remote";
      remoteSessionId: string;
      workspacePath: string;
      workspaceIdentity: string;
    };
```

The Host must validate the scope's session, identity, path, and current registry generation. Remote scopes missing identity, referencing released/old generations, or crossing logical sessions fail closed.

After R1 completes, delete the old initialization protocols and responsibilities:

- `InitRemote`
- `InitRemoteWorkspace`
- `InitRemoteSshHost`
- `InitRemoteWslHost`
- Main-driven WSL acquire/release
- Remote Host process maps, pools, and independent shutdown barriers

## 6. Scoped Attachments and Trusted Client Modes

```text
Desktop renderer port
  attachment context = desktop-continuous
       |
       +--> local scope or remote scope --> scoped facade

Mobile relay port
  attachment context = web-remote-replayable
       |
       +--> local scope or remote scope --> scoped facade
```

- `clientMode`/`deliveryKind` inside caller payloads are always cleared and injected by the Host from the trusted attachment context.
- Each port independently maintains subscriptions, seqs, backpressure, and dispose; slow mobile consumption must not block the desktop real-time chain.
- Attachment disconnection releases only the attachment itself; connections must not be destroyed while workspace tabs, mobile owners, Bots, or other attachments still use them.
- Renderer reloads rebuild only attachments, reusing the original Local Host, registry, and logical sessions.
- `remoteSessionId` is used only for in-window source routing and does not replace `workspaceIdentity`.

When a remote directory binds from the connection root to a canonical workspace, desktop attachments must use a two-phase switch:

```text
Old attachment A (registered by the renderer)
        |
        v
The Host binds the canonical context and invalidates A under the new generation
        |
        v
Main creates candidate attachment B and delivers the port to the renderer
        |
        v
The renderer registers B's services and returns attachment-ready(B)
        |
        v
Main promotes B to the current renderer attachment
        |
        v
The BindRemoteWorkspaceContext IPC returns; the caller re-reads B's services
```

- The renderer-visible completion semantics of `BindRemoteWorkspaceContext` are not "Main has delivered the port" but "the renderer has registered the new port".
- Host generation changes continue to fail closed, allowing a bounded unavailability window between A and B; callers must not continue issuing RPCs to A before bind returns.
- When B delivery fails, readiness times out, or an expired ACK is received, B must not be promoted to the current attachment; the failure flow reclaims candidate B, after which connection, binding, or reload callers release or retry the logical session under existing policies.
- After readiness, callers must not continue using A services captured before bind and must re-read B from the renderer session store by the same `remoteSessionId`.
- Attachment generation changes alter only the desktop `desktop-continuous` port, without creating new Hosts, remote connections, or Agents, and without touching mobile/Bot `web-remote-replayable` attachments.

## 7. Controller Projection Protocol

Window-level V4 topics:

- `controller/workspaces`
- `controller/tasks-index`

Both topics provide `subscribe` / `unsubscribe`, `snapshot` / `delta`, `seq + logEpoch`, and resync after gap detection.

```text
task-index (membership left table)
             |
             +-- sessions-index live overlay
             |
             +-- source availability
             v
        controller task row
```

`ControllerProjection` saves only workspace/connection facts, task membership/meta, live overlays, and offline summaries; it does not save conversation rows, streams, permission payloads, tool payloads, or runtime snapshots.

The Host Controller maintains for each source a passive
`sessions-index` subscription with `runtimePolicy: existing-only`, merging title, phase, pending-interaction, and activity summaries as in-memory live overlays
into task-index membership; live status is not written back to SQLite, avoiding leftover pseudo-running states after process exit.
Subscriptions observe only already-existing runtimes and cannot start local Agents, create remote runtimes, or trigger remote reconnections because a list was opened.
When a runtime is unavailable or changes generation, that source's live overlay is cleaned up and atomically replaced after a new snapshot is received.

The Renderer keeps only one window-level shared subscription each for `controller/workspaces` and `controller/tasks-index`.
`listTaskList` requests with the same projection revision and same query parameters must be single-flight and reuse results, forbidding each
`useGlobalTaskList` call site from subscribing independently and repeatedly reading everything on the same frame.

Shared-subscription invalidation granularity must land on queries, rather than clearing all list caches whenever any Controller frame arrives:

- `controller/tasks-index` snapshots, gap resyncs, or deltas whose old rows cannot be identified may conservatively invalidate related scopes;
- Upserts/removes with known old/new rows invalidate only queries whose workspace scope hits and whose `kind` intersects the membership
  before and after the change; for example, timeline tasks' live/activity changes must not also refresh pinned/archived;
- `controller/workspaces` maintains only workspace facts/cursors and does not directly invalidate task lists. Source online/offline transitions, removals, and
  reconnections' effects on list-visible rows must synchronously publish `controller/tasks-index` deltas;
- Manual refreshes and compatibility-period legacy task-list versions may still force bypass of the query cache;
- Related deltas arriving consecutively within the same renderer scheduling cycle may be merged in bounded fashion, but unbounded debounce must not delay
  desktop continuous list status.

```text
controller/tasks-index delta
          |
          v
  Workspace scope hit? -- no --> retain that query cache
          |
         yes
          v
     Old row known? -- no --> conservatively invalidate all kinds in that scope
          |
         yes
          v
Old membership kind ∪ new membership kind
          |
          v
Invalidate only intersecting query caches --> merge one renderer revision in the same scheduling cycle
```

Task addresses:

```ts
interface WindowHostTaskAddress {
  remoteSessionId?: string;
  workspacePath: string;
  workspaceIdentity?: string;
  taskId: string;
}
```

Read scopes:

- Timeline, Pinned, Archived, Active, and Search aggregate current local and connected/temporarily offline remote scopes.
- Search queries only online sources; offline sources can display only existing summaries and do not fabricate new search results.
- Grouped continues to use the local task index's membership/order, consuming only local task facts provided by the Controller.
- WSL connections are still reused within the window by distro/user; logical session closure releases only the corresponding workspace runtime.
  When tasks are running, release is delayed until the count reaches zero; rapid reopening uses workspace generations to invalidate not-yet-started old
  releases, and new attachments wait inside the Host until in-flight releases complete.

List-source write operations execute after the Controller resolves a unique source: pin/unpin, archive/unarchive, delete/restore, mark read/unread, local grouped membership/order, and opening/resuming tasks from lists. Offline states, identity mismatches, or non-unique addresses fail explicitly, without attempting local fallback.

Cross-workspace list operations must not reuse ambient scoped facades captured when the initiating component rendered. When the target is a local workspace,
initiate from the window base attachment and have the Controller resolve the unique local source; when the target is a remote workspace, must
use the target tab's exact `remoteSessionId` attachment. When the target remote is disconnected, fail and roll back optimistic state, forbidding fallback by
identical `workspacePath` to base/local or other remote attachments.

```text
Renderer (may still capture an old remote ambient facade)
          |
          v
First activate the target tab and read workspaceIdentity + remoteSessionId
          |
          +-- local target  --> window base attachment --> Controller unique local source
          |
          +-- remote target --> exact remoteSessionId attachment --> corresponding remote source
                                  |
                                  +-- session disconnected --> roll back, no fallback
```

After entering a workspace/conversation, files, Git, terminals, Agents/sessions, and the like are still accessed through validated scoped facades, without expanding into explicit Controller routing.

## 8. Realtime Boundaries

- One WindowHostRuntime registers only one realtime `hostId`.
- Owner/lease/stale-run/session routes continue to be isolated by `workspaceKey + taskId`; owner determination must not be deleted because of shared-host merging.
- Desktop retains direct continuous; replayable runtime-state recovery messages are not spliced in.
- Mobile Web must pass through replayable gap/snapshot recovery boundaries and cannot bypass recovery to consume desktop continuous directly.
- Remote workspaces' bridges, snapshots, queues, owner commands, caches, and deduplication keys must carry `workspaceIdentity` and `remoteSessionId`.
- Submitted busy/running inputs from desktop and mobile uniformly enter the CLI/runtime `CommandInbox`; FIFO follows the CLI's serial
  admission order. The Renderer retains only unsubmitted drafts and pending optimistic overlays, and the Host's
  owner/lease handles routing only, without saving a second accepted input queue.

## 9. Remote RPC Compatibility Layer

R1 uses `LegacyRemoteWorkspaceRpcContract` to type-wrap existing remote service channels and validate channel completeness, without adding handshakes, version negotiation, remote deployment requirements, or persistent fields.

- File, Git, terminal, and Agent/session are provided by remote authorities.
- Desktop app-global services are provided by local authorities.
- The lifecycle semantics of the SSH window cache, WSL TTL/running-task protection, and Docker/Server dedicated logical sessions are unchanged;
  SSH pending connect's last-waiter cancellation is the sole newly added underlying abort boundary.

## 10. Implementation Slices

1. Specifications, the feature graph, the conversation case catalog, and the coverage matrix go first, collecting baselines for PIDs, connection reuse, reloads, mobile attachments, and task lists.
2. First write contract tests for control protocols, registries, scoped attachments, projections, and disconnection/recovery.
3. Migrate remote connections, logical sessions, and generation lifecycles into WindowHostRuntime.
4. Converge Main into thin forwarding of requests, events, and MessagePorts.
5. Unify base, remote, mobile, and Bots as scoped attachments of the same Host.
6. The Host aggregates task facts and list write routing; the Renderer becomes a window projection consumer.
7. Delete the old Remote Host architecture and complete logs, fact documents, full gates, and representative-chain E2E.

## 11. Acceptance Cases and Pruning

Acceptance cases are registered in the R1H group of `docs/conversation-session-case-catalog.md`, and the coverage matrix is registered in `docs/testing/conversation-session-e2e-coverage-matrix.md`.

Confirmed E2E pruning: SSH covers the complete representative chain; dual windows and Renderer reloads are covered separately; WSL, Docker, and Server transport differences are covered mainly by contract/integration tests with platform smoke. Mobile attachment and Bot reuse must cover the "does not create extra Hosts/Agents" assertion. Grouped verifies only that local-only semantics have not expanded.

Gate order: targeted tests, `pnpm test:unit`, conversation coverage audit, Desktop E2E typecheck, `pnpm typecheck`, `pnpm lint`, Electron representative E2E, container conversation E2E, platform smoke, and before/after comparisons of PIDs/connection counts/task lists/routing/exit residue.

## 12. Observability and Exit

- The Process Monitor and lifecycle logs display window Host PIDs and connection, logical session, and attachment counts.
- Process, session, connection, and port starts/stops use production `info`; recoverable exceptions use `warn`; unrecoverable handshake/process errors use `error`.
- Per-item information at the same order of magnitude as message streams, such as V4 frames, stream deltas, and tool updates, may use only `debug`.
- Window closure/App exit must release connections, ports, and Agents within bounds; one remote connection's failure or closure must not affect local or other remotes.
