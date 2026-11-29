# Window Level WSL Remote Host Sharing and Resource Life Cycle Design

## Status of implementation

Phases 1, 2 already in place `fix/wsl-remote-process-cleanup` Completed; Stage 3 has completed automation validation and real Windows + Ubuntu in this range WSL PID Authentication. I'll see you at the running evidence. `docs/testing/wsl-host-pooling-runtime-evidence.md`.

Real environment verified with window distro/user 1, 3, and 5 logical workspaces only one Windows remote Host and one WSL `pixcode-server`; Last person released by 60 seconds idle TTL Recovery, whole App normal close Skip TTL and completed in a sample window of about 4 seconds Host/server Recycle. The border between the former and the latter is covered by automated tests and has not yet been filled with real task, real mobile phones and updated installation operational injections.

## Audit and Amendment: Active Run Authority Borders

The first edition will be completed. `sendPrompt()` Promise's pending area is used as a workspace running task. The border does not exist: `sendPrompt()` Returning orders. ACK, model outputs and tool implementation can continue. ACK Then lower the workspace count to 0, and will get off tab immediately. `disposeWorkspace()`, break it's not over Agent run.

The candidate boundaries are as follows:

```text
send ACK → only indicates that the command has been received; prohibited as idle/release boundary
turn terminal → stream has been closed; Agent active lock may still not be released
session ready → prompt_completed / prompt_failed, Agent has released active lock
```

This design selection `session ready` Completed boundary as active run:

```text
sendPrompt(taskId, traceId)
  → Subscribe to task ready event first
  → workspace activeRun(taskId)=true
  → Report workspace count and derived Host aggregate count
  → send ACK (does not change count)
  → session ready
     → activeRun(taskId)=false
     → Update workspace/Host count
     → If the workspace is pending release, execute release
```

- One. task/session At the same time have at most one active run; Repeat begin must wait.
- ACK Failed and run unsubscribed without starting.
- Ready event before ACK This is not an option. ACK Subsequent remarking running.
- Workspace count is a state of authority; Host Aggregate count from all workspace active run, no longer maintaining the second set `runningPromptCount`.
- Ask meta not to forge workspace education when it does not exist; Keep short RPC in-flight Fallback is used only to quit the diagnosis and not to participate in the workspace decision.
- If a subsequent confirmation is made that there is still a need to keep the session alive, the Background Handle must access the same tracker as an independent owner and cannot be returned to Promise pending.

### Shared Host proxy state cleanup

`taskMetaById` Workspace event subscription belongs to the Desktop Host proxy layer, remote `disposeWorkspace()` They won't be automatically cleaned up. `ReleaseRemoteWorkspace` At the time of completion, the following must be done:

- Delete `workspaceKey` That's the whole task meta.
- Save and dispossess `onDynamicWorkspaceEvent` returns the subscription to Disposable.
- Deletes the workspace profile record to ensure that future subscriptions can be re-subscribed when attach is restarted.
- Clean up the workspace closed tracker state; Active run still needs to be delayed when it exists.

### Return Test

- `sendPrompt` ACK Close workspace when returned, session is not ready: no callable `releaseWorkspacePreparation()`.
- Ready after arrival: sending request just once.
- Ready before ACK Continuation: Final count is 0, active run.
- Two workspaces run in parallel: workspace count independent, Host aggregate is the sum of both.
- Workspace clean-up after task meta, workspace subscription and solution; Reastach can resubscribe.

## Feature Summary

| Field                 | Value                                                                                                                                                                                                                                                                                                              |
| --------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| Change                | Desktop WSL Remote workspace from "A Workspace" Host/server Adjust to "Same window, same distro, same Linux user Host/server) and fills the workspace runtime recovery, connection and release controls and exit barriers.                                                                                         |
| Primary goal          | Multiple WSL Reduce repetition when workingspace is used in parallel `wsl.exe` Start and `pixcode-server` Permanent memory, while maintaining workspace, desktop and cell phone remote control borders.                                                                                                            |
| User-visible surfaces | WSL Connection, remote directory selection, remote workspace tab, close workspace, real window close, App exit, upgrade installation, Renderer reload, cell phone `/remote` attachment.                                                                                                                            |
| Pool scope            | The current product contains a visible content although limiting a single window `windowWebContentsId`; Do not cross the Electron window share.                                                                                                                                                                    |
| Idle policy           | Last valid workspace citation and draining task go into 60 seconds TTL; Real close window, App exit and update installation skip TTL, immediately implement open-ended recycling.                                                                                                                                  |
| Existing docs         | `docs/wsl-remote-workspace-design.md`,`docs/remote/wsl-remote-realtime-boundary.md`,`docs/superpowers/specs/2026-07-19-wsl-remote-process-cleanup-design.md`,`docs/superpowers/specs/2026-07-13-window-scoped-ssh-remote-host-pooling-design.md`,`docs/architecture/pixcode-code-architecture-overview.md`.        |
| Main code owners      | `packages/desktop/src/main/desktopRemoteSessions.ts`,`packages/desktop/src/host/index.ts`,`packages/desktop/src/host/remoteWorkspaceServiceCollection.ts`,`packages/server/src/remote/wsl-backend.ts`,`packages/server/src/remote/connect.ts`,`packages/services/src/pixcode-agent/pixcodeAgentProcessManager.ts`. |

## Background and verified facts

Current WSL They are not the only ones who have a problem with the Internet, and docker and server remote use dedicated host; Just... SSH Use window level Host Pool. The same. WSL Every logical session opens multiple workspaces creates a UtilityProcess Host, and by independence `wsl.exe` stdio connection starts a standalone `pixcode-server`.

```text
Current: Three WSL workspaces in the same distro

Desktop Main
├─ Host A ─ wsl.exe ─ pixcode-server A ─ Agent(workspaceKey A)
├─ Host B ─ wsl.exe ─ pixcode-server B ─ Agent(workspaceKey B)
└─ Host C ─ wsl.exe ─ pixcode-server C ─ Agent(workspaceKey C)
```

3 completed handshakes in run-state measurements but not yet started actual task `pixcode-server` RSS Approximately 165 MB, 156 MB and 164 MB, totalling approximately 485 MB. This number does not contain Windows UtilityProcess Host, started with workspace Agent and start as needed MCP Process, so that it can only serve as a current duplicate server baseline and cannot be written into a fixed product budget.

This design is qualified by the following facts:

- Far `createLocalServices()` and `PixCodeAgentProcessManager` Enabled to press in a server `workspaceKey` Manages multiple workspaces.
- Agent Mainly press workspace management, not "a conversion one" Agent"; A workspace Agent Could load more than one session.
- MCP Subprocesses are started by configuration and usage, without assuming that idle server necessarily exists MCP Process Tree.
- Server deploy already has version matching check; The normal hit version will skip the big file upload, but the first installation or version upgrade may still be multiple backends and executed.
- `WSLBackend.resolveInfoPromise` Only single backend caches; Different dedicated backends still repeat the avilbility, distro list and home detection.
- UI Called `releaseWorkspacePreparation()` The expression "workspace" no longer requires preheat runtime, but the current adapter is empty to create a workspace-level resource recovery closed loop.
- Normal desktop WSL I have to keep it. `desktop-continuous` Not for share of host registered cell phone `relay_bridge`.
- Process cleaning design requirements for real closes, App exits and upgrades for flat recycling Host and prohibition of calls `wsl --terminate` / `wsl --shutdown`.

## Definition of the problem

The question is not simple. `wsl.exe` Most owner, logical session, and workspace runtime are now tied to one layer:

```text
current coupling

remoteSessionId close
  = RPC port closed
  = Entire UtilityProcess Host shuts down
  = WSL server connection closed
  = All workspace runtimes in this server are closed
```

The advantage of the dedicated model is simple and faulty, but it's the same. distro/user Multiple workspaces cannot reuse remote service maps that were already supported by multiple workspaces. Increasing the detection of caches or connections alone will not eliminate the main resident costs of duplicate server; Copy Directly SSH Pool will be given a zero reference to workspace Agent Staying in the window for a long time, creating another resource.

The design must therefore address simultaneously:

1. Host/server Level shared.
2. Independent session attach/detach.
3. workspace Agent/runtime Released independently.
4. Zero quotes host 's idle recovery.
5. First connected, detected and deployed single-flight With competition.
6. Close the window/ App exit/update installation with high priority certainty recovery.

## Objective

- Same window, same normative distro, same Linux user WSL Workspace to share one UtilityProces Host, one `wsl.exe` statio service control and one `pixcode-server`.
- Every workspace maintains its independence `remoteSessionId`,`attachmentId`,`workspaceIdentity`,`workspaceKey` And Renderer RPC port.
- Close single workspace only detach logical session; Release the workspace when it has no desktop/phone references and does not run the task Agent/preparation runtime.
- Workspace finally quoted closing but still running into driving; Ask before release after arriving at the triminal state.
- The whole pool zero-quoting workspace goes 60 seconds TTL; TTL Host, Reconnecting Internal TTL Release due Host/server.
- Real close window, App exit and update installation cancelled TTL Stop the new attach and immediately enter the existing boundaries.
- Co-connection with pool, environmental detection and deploy non-duplication; The first installation/version upgrade will not compete to fix statusing files.
- Maintain Disktop continuous, mobile available, owner/lease It's not like you're a writer, you know?
- 1, 3, 5 WSL Workspace, stay. PID, RSS, the real Windows + connection time-consuming and closed for recycling WSL Evidence.

## Non-target

- Do not cross the Electron window or cross the Desktop App instance share Host.
- No, I don't. `pixcode-server` We're listening. TCP/Unix Socket's permanent daemon.
- Do Not Call `wsl --terminate` or `wsl --shutdown`, don't stop the whole distro.
- Do not scan or clean user processes by process name, and do not expand the existing boundaries of owner registry.
- Docker backend instead of shared pool; Docker consainer's owner and separator are designed separately.
- No change. SSH Pool's cache strategy.
- Do not add UIs, settings or user configurations TTL; Current period TTL Fixed to 60 seconds and tested through internal constants.
- Do not sink to Desktop Main in the status of task, sstream, queue, snapshot, permission or election.
- Do not change App with Agent It's... `@pixcode/protocol` unless the existing service is proven at the time of implementation RPC Unable to express workspace runtime request; If you have to change, the protocol spec and runtime scheme needs to be updated separately.
- Non-commitment WSL ♪ Distro ♪ PixCode Show after exit `Stopped`; The recipient. PixCode-owned Host, Server and Agent.

## Clarification Log

| Round | Question                                        | Decision                                                                                                                                    | Boundary fixed                                       |
| ----- | ----------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------- |
| 1     | Spec?                                           | Only one comprehensive spec is written, describing the phased implementation.                                                               | A target design, an acceptance standard.             |
| 2     | Last?                                           | 60 seconds left after zero reference idle TTL, provided that the life cycle is managed on a single point and does not introduce a new race. | TTL Holds only by Main Poland.                       |
| 3     | TTL \_Other Organiser                           | App Quit, really close the window and update installation immediately cancelled TTL And release.                                            | Downer teardtown takes precedence over the cache.    |
| 4     | Pool Crosses Window?                            | Do not cross windows; Current single window limits further reducing the risk of realization.                                                | Key still contains `windowWebContentsId`.            |
| 5     | Finally workspace closed but still running how? | (a) Maintaining runtime driving, task release after completion; App level teardtown does not wait for natural completion.                   | UI detach separates the life cycle of runtime owner. |
| 6     | Overall programme                               | Use window level WSL shared pool.                                                                                                           | Do not use quick wins or App daemon only.            |

## Programme comparison

### Option A: Window Level WSL (Appliced)

General in Disktop Main WSL Host separated from logical session, reuse existing `AttachServicePort` And there's a lot of workspace service graph.

Advantages:

- Directly eliminates the same window distro/user Repeated Host/server.
- Do not introduce remote listening ports and daemon security models.
- Consistent with current single window product limits, the fault field is clear.
- ♪ can be maintained ♪ `remoteSessionId` And Renderer API External syntax.

Cost:

- Main needs to maintain pool, attachment, idle timer and connections single-flight.
- A new workspace runtime reality must be added.
- Sharing failures affects all workspaces with the same cool, and requires clear broadcasting and the restoration of semantics.

### Option B: Maintained, only caches and throttles (not used as the final option)

It can serve as a pre-option stage for option A, but it does not eliminate duplication `pixcode-server` and the local host service graph's resident cost, so it cannot be used as the completion state of this feature.

### Option C: App Global WSL daemon/pool(not used)

Cross-window or over-app case sharing can further reduce resources, but requires sustainability of owner, remote assurance, version upgrades, cross-window access and daemon orphan governance. The current product allows only single windows, and there is no need to cover the complexity of this group.

## Process sprawl and component duties

```text
Desktop Main (lifecycle owner)
└─ Window-scoped WSL Host Pool
   key = windowWebContentsId + canonicalDistro + linuxUser
   │
   ├─ Remote Host UtilityProcess
   │  ├─ local remote-workspace service wrappers
   │  ├─ attachment registry
   │  └─ workspace lifecycle coordinator
   │
   └─ WSLBackend / wsl.exe stdio connection
      └─ one pixcode-server
         ├─ workspaceKey A → Agent runtime A
         ├─ workspaceKey B → Agent runtime B
         └─ workspaceKey C → Agent runtime C
```

### Desktop Main

Main only manages process, logical session and session life cycle:

- Calculator `poolKey` and get-or-create Host.
- Execute a connection to the same pool single-flight.
- For each `remoteSessionId` Create an independent Attachment.
- Born from logical session and mobile attachment workspace/pool Reference.
- Manage each Host only 60 seconds idle timer.
- In the window/App/update Cancel timer and enter the buttondown barrier.
- Host not notifys all association logical session when exits abnormally, but does not save the task state.

Will WSL ♪ Pool from already bigger ♪ `desktopRemoteSessions.ts` Got it. `packages/desktop/src/main/remoteWslHostPool.ts`; This document is only for the paper state series, single-flight# I'm not responsible # IPC Parameter parsing or UI notification.

### Remote Host

Remote Host holds a share `activeServices`, by multiple `AttachServicePort` Exposure to logical session. It is responsible for:

- Registration, repetition of attach protection and detach.
- Attachment to workspace attachment.
- Workspace Quote Zero Agent/preparation Release request.
- task running/terminal The life cycle is coordinated with the drawing workspace.
- Stop new attachment and release all in stages service/connection.

### WSL backend / connect layer

- A pool host only creates one `WSLBackend`.
- `resolvedInfoPromise` Continue to ensure inside the backend single-flight.
- Main/Host Upper pair of pools `connectRemote()` Only one is allowed. in-flight Promise.
- Only the Windows Child, which was created clearly by yourself, continues with stdin EOF is the normal server exit path.

### Remote pixcode-server / services

- Continue with one `createLocalServices()` Service multiple workspaces.
- `PixCodeAgentProcessManager` Keep pressing. `workspaceKey` Segregation Agent.
- Realize a workspace that can wait and wait preparation/runtime release; Not just close the Renderer port Agent.
- Runtime releasing task/session Sustained data, release only processes and re-established RAM resources.

## Identity Model

### Pool identity

```text
poolKey = encode(
  windowWebContentsId,
  canonicalDistro,
  linuxUser
)
```

Rules:

- `windowWebContentsId` It must exist, even if the current product has only one window, it must not be omitted.
- press after distro trim WSL returned canonical distribution name for key; Can't just rely on UI display label.
- Linux user must be back effective user. Unvisible user should be completed with a network detection and safe integration of the profile key to the build tool key.
- No, I don't. `$HOME` As our official duty; Home directory can be customised.
- `workspacePath`,`workspaceIdentity`,`remoteSessionId`, server asset version does not enter the pool key.
- Do not write secret, environment variable content or complete code to key or log.

Before the connection starts distro/user Possible default, so acquisition is divided into two layers with the final education:

```text
connectKey = windowWebContentsId
  + normalizedRequestedDistroOrDefaultSentinel
  + normalizedRequestedUserOrDefaultSentinel

resolvedPoolKey = windowWebContentsId
  + canonicalDistro
  + resolvedLinuxUser
```

- `connectKey` Only for the first time before single-flight Can't be as long-term idity as ready Host.
- The same. `connectKey` Start up to one Host at the same time, avoiding multiple defaults distro/user Request to repeat the connection before resolve.
- Post Resolve Atomic Registration `resolvedPoolKey`, while retaining `connectKey → resolvedPoolKey` within the process, until Host disposed or WSL Discovery Cache is invalid.
- If the other one is taken over by the same person, `resolvedPoolKey` New Host does not publish attachment; Waiter moves to established Host, new Host enters disposose. The path to the conflict must be tested in units.
- Visible distro/user Allows a condolence after the first resolve when the default value is eventually resolved to be the same as the status; Use different for first-time simultaneous requests `connectKey` It can result in a short-lived loser host, but not in two bodies perm.

### Logical session identity

`remoteSessionId` Keep saying one. Renderer/Main logical remote workspace route:

```text
workspace A → remoteSessionId A → attachment A ─┐
workspace B → remoteSessionId B → attachment B ─┼→ shared WSL Host
workspace C → remoteSessionId C → attachment C ─┘
```

Close `remoteSessionId A` It's not equal to closing the shared host.

### Workspace identity

All semantics continue to be used:

```ts
workspaceKey = workspaceIdentity?.trim() || workspacePath;
```

Document reading and writing, Git, triminal and common cwd continue `workspacePath`. Main, Host, Mobile attachment, program review and Agent Releasing requests must be carried simultaneously `workspaceIdentity` and `workspacePath`, it is forbidden to match only by path.

## State model and authoritative source

### Host pool state

```ts
type RemoteWslHostState = "connecting" | "ready" | "draining" | "idle" | "disposing" | "disposed";

interface RemoteWslHostEntry {
  process: ElectronUtilityProcess;
  generation: number;
  target: SanitizedWslTarget;
  resolvedDistro?: string;
  resolvedUser?: string;
  state: RemoteWslHostState;
  readinessPromise: Promise<void>;
  idleTimer?: ReturnType<typeof setTimeout>;
  disposePromise?: Promise<void>;
}
```

This is the design form and does not require the type of reproduction to be performed word for word; However, the following non-variables must be retained:

- Onepol key and at the same time at most one non-disposed Host environment.
- One Hostenty at most one idle timer and one dispossessed Promise.
- `generation` (a) Unarranged incremental increase; Timer, ReadyContinuation and Edit callback must compare at the same time anentry objects with a powering.
- `disposing` After refusing a new attach; The caller needs to create a new Host until the old entry is removed from the Map.
- Map Delete Compliance compare-and-delete, the old Host export cannot delete the new Host with the key.

### Logical session state

```ts
interface AttachedWslWorkspaceSession {
  host: RemoteWslHostEntry;
  attachmentId: string;
  workspacePath: string;
  workspaceIdentity?: string;
}
```

Main doesn't save extra derivatives. `refCount`. Desktop references are derived from attached logical sessions; Cell Phone Reference From Existing shared-host Attachment registry. Maintaining the index is permitted when judgement is required, but the index can only be maintained by attach/detach The same atomic entrance is updated and must be tested for consistency.

### Workspace runtime state

```text
active
  ├─ refs > 0                         → active
  └─ refs = 0
     ├─ running task exists           → draining
     └─ no running task               → releasing → released

draining
  ├─ new attachment arrives           → active
  ├─ task reaches terminal state      → releasing → released
  └─ owner teardown                   → forced bounded shutdown
```

The authority to use whether or not to run is still in place. Host/Far Agent/session service. Main can hold the "workspace is drawing" life-cycle marker, but not copying task content, sstream event or snapshot.

It's a workspace runtime. acquire/release Use independent, monotony incremental workspace generation. Main, when re-establishing a logical session with workspace, must send acquire promotion first to Host and wait ACK Got it. ACK Later, Attach. RPC MessagePort. Host cancel older, pending releasing; If old release entered `releaseWorkspacePreparation()`, and wait until it's finished. ACK. Releasing new session before completion resume/create/sendPrompt.

```text
close generation=7
  → ReleaseRemoteWorkspace(generation=7)
      → releaseWorkspacePreparation in-flight

reopen generation=8
  → AcquireRemoteWorkspace(generation=8, requestId)
      → invalidate pending release generation<8
      → await in-flight release generation=7
      → RemoteWorkspaceAcquired(generation=8, requestId)
  → attach service port
  → resume/create/sendPrompt
```

Accomplish the equivalent of "build Host": Main executes cacheable, failed and unsettled for provisional target WSL Oh, yes, yes, yes. WSL Canonical distro name in list with `id -un` Host roll call after actual Linux user `getOrCreate`. Therefore, the provivionic key is only for use in resolver single-flight/cache, will not become long term idity; Diffault target, visible equal value target, different case but WSL Lists the targets that end up with the same name in the same address. Co-resolver can re-detect, but resolved `getOrCreate` Must guarantee only spawn one host. App/window When closing during resolution, completion of submission must be rechecked shutdown/window state, cannot create host after telephonedown snapshot.

Main Waiting acquire ACK It must be 10 seconds deadline; Deadline only terminates this logical confect, no bypasses. ACK Attach, can't kill the shared host who still serves other workspaces. Host exit/App Buttown must re-engineer all pending acquire waiter. \_Other Organiser `AcquireRemoteWorkspace` It's already been distributed, so... timeout/cancel Can't just discard waiter: Main must immediately match best-effort Send compensation. If it works, ACK When the waiter gives up, Main must confirm that the workspace is not arrived desktop/mobile One more time, own. ACK Carrying a redeal; release; Failed ACK No compensation is required. Even if this is the first release with an old source in Host release-in-flight Overlapping but not implemented, late ACK It's still gonna be finished after the old release.

Acquire ACK Success means only that Host has given the workspace promotion runtime owner, and not that the task log logatachment has been created. ACK If `AttachServicePort`, render port transfer or session tracking failed, Main has to perform compensatory work for the same cause `ReleaseRemoteWorkspace`, re-release the pool owner; Release only the poor owner for the workspace runtime in the release of sared host. Cell phone. shared-host Attachment must verify bounds before creating or moving MessagePort `workspaceGeneration`, the illegal session is not allowed to leave Host without the caller holding an attachment.

```text
AcquireRemoteWorkspace(generation=N) → ACK
  → validate generation
  → AttachServicePort
      ├─ success → logical session owns runtime N
      └─ failure → ReleaseRemoteWorkspace(generation=N)
                  → release pool owner
```

## Create, reuse and cancel sequence

```text
Workspace A connect
  → Main canonicalize provisional WSL target
  → reserve pool entry(connecting, generation=N)
  → create Host
  → create WSLBackend
  → resolve distro + Linux user
  → detect/deploy/start pixcode-server
  → Host Connected
  → entry(ready)
  → AttachServicePort(A, workspace context)
  → publish RemoteServicePort(A)
```

Along with the target:

```text
Connect A ─┐
Connect B ─┼→ same readinessPromise → one detect/deploy/server start
Connect C ─┘

ready
  ├→ independent attachment A
  ├→ independent attachment B
  └→ independent attachment C
```

Cancel rules:

- Cancel a pending logical condition only to remove the waiter.
- Every time. `wslHostPool.retain()` The created pending owner must be released by a single symmetrical closing function; After acquire regulation is cancelled, a walk-in catch cannot reduce the reference again. Successful attach is the one person who transferred from sending connection to the tracked log session, with the session following the only follow-up request.
- Only when all waiters are cancelled, Host still connectating and no adhesion.
- Post is ready and old cancel cannot destroy a host that has been reused by another session.
- App/window/update Shutdown unconditionally overwrite the waiter rules, reject all pending and release Host.
- `setupRemoteConnection()` Post Lifecycle token must be detected when recovery after shutdown, and cannot be reissued.

## Workspace detach and runtime recycling

```text
Close workspace A
  → Remove A from logical session map
  → DetachServicePort(attachment A)
  → derived workspaceKey A of desktop/mobile refs
     ├─ refs > 0
     │ → keep runtime
     └─ refs = 0
        ├─ no running task
        │  → disposeWorkspace(workspaceKey A)
        └─ running task
           → mark draining(A)
           → terminal event
           → re-check refs
              ├─ refs > 0 → active
              └─ refs = 0 → disposeWorkspace(A)
```

`releaseWorkspacePreparation()` It is essential to move from an empty operation to a real life cycle portal and to satisfy:

- Parameters used `workspaceIdentity` fallback `workspacePath` Parsing `workspaceKey`.
- and `disposeWorkspace()` Or the equivalent. Agent manager API To form a single realization without preserving two sets of release syntax.
- (a) Arguments, etc.; Repeat Call Repetition in-flight Or return the release.
- Same workspace `ensureAgentReady()` Cross-clining or using the power to prevent "release after completion" warm-up Reissued. Agent".
- Running challenge does not kill directly when it exists Agent; Return specified busy/draining The result, or delayed call by Host coordonator.
- The owner teardtown can bypass the busy retention policy and enter the whole host-based zone of the shutdown.
- Only release process, watcher, MCP Transport and recreate caches, not delete session/task Durable data.

## Pool idle TTL

pol can only enter if the following conditions are met: idle:

1. There's no such thing as an attack on the Internet.
2. No mobile with Host shared-host attachment.
3. No, no, no. workspace/running task owner.
4. Host is ready, and there is no pending condition waiter.

```text
last owner released
  → entry.state = idle
  → install timer(entry identity, generation=N, 60s)

new connect before deadline
  → compare current entry + generation
  → clear timer
  → state = ready
  → attach

timer fires
  → compare current entry + generation
  → re-check all four idle predicates
  ├─ predicate false → no dispose; transition to ready/draining as derived
  └─ predicate true
     → state = disposing
     → remove/mark entry atomically
     → disposeHostProcessAndWait
```

TTL Constant naming and centralized definition, cell testing can be injected clock/fake timer; Do not disperse at multiple call points `60_000`.

## Real close window, App exit and update installation

Over the top of the top of the line and drawing task:

```text
real window close / app quit / update install
  → manager enters shuttingDown
  → reject new Host, connect and attachment
  → cancel all Host idle timers
  → reject pending connect waiters
  → snapshot all dedicated/shared/bot Hosts
  → dedupe by process identity
  → dispose all Hosts in parallel
  → await aggregate bounded barrier
  → continue window destruction / app quit / update handoff
```

- {\bord0\shad0\alphaH3D}Renderer reload, not own teardown; Rehabilitating logical session as currently designed.
- Minimize and hide to the tray without triggering idle and without reducing workspace owner.
- App exit occurs in idle TTL Cancel timer immediately and release without waiting TTL.
- App exit occurs when workspace draining without waiting for the task natural end, reuse existing Host/server/Agent shutdown deadline.
- `before-quit` window `closed` Same call that must be hit with the update submission single-flight result.
- WSL We've got to get into the existing ones. app-level Remote Host Full Snapshot, not just windows `closed` event.

## Detection, deployment and `wsl.exe` Co-management

### Detect Cache

Cache in two layers:

- Pol Host Life Cycle: Backend `resolvedInfoPromise` Reuse permanently.
- Main process level read-only: `wsl --status` 5 seconds for distro list TTL Cache; User Refresh WSL Allows active failure when interfaces or connections fail.

Linux user,`$HOME` And the actual distropy must be within the specific host target range and cannot be based solely on Windows users for a permanent global cache. Cache removed project must be removed and subsequent connections can be retried.

### Connect to the current

The same poolKey Use single-flight Not semaphore; The connection to the different distro allows simultaneous distribution. If true track proof WSL VM is still running system-level lock competition in different distro and adds a global semaphore, and cannot write a dead-serial strategy first on the basis of estimates.

### Deploy single-flight With the lock

Normal version matching continues to skip upload. First installation/upgrading must satisfy:

- The same host-deploy reuses readies Promise.
- Cross-window or second App example cannot compete for the same fixed even if they do not share a pool `${remotePath}.new`.
- Still path uses an unpredictable and only suffix for this deployment.
- Finally replaces the atomic name in the same filesystem.
- distro/user/server Use remote lock; install root; Lock must be restored after the lock-holder exits abnormally.
- Lock inside recheck the version and waiters cannot upload it unconditionally after being locked.
- Clears only the status file of this owner, without the broad glob.
- Deploy lock only provides a mutual rejection, not a substitute for locking in the network deadline; Each manifest CDN The candidate's response head and the body have to be read. `manifestRequestTimeoutMs` restrain, after time has elapsed, to allow subsequent connections to be retried.
- One deploy transfer must be fixed to the same stock; GLM Skipping judgement, local customize and final writing decision must be the same SHA-256 Quickshot. Semantic versions are the same but SHA (b) The need for redeployment in case of change; SHA The same shall not be repeated for uploading because of changes in the labels of the version.
- The choice of the actual source of resources must be based on: mock-cdn (i) Use mock method when complete; mock Manifest exists but the target Component file is incomplete and configured CDN When the fallback is, SHA The judgment and the materialize must be changed to the same fresh CDN manifest. Don't use mock. SHA Once the verdict has been passed, it's uploaded. CDN It's not for reading. SHA Download the whole thing first. GLM artifact.

The remote lock must be overridden. `deployServer` Transaction, not just one. `installFile()` or `installDirectory()`: Lordserver, Node Runtime, Agent Bundle, official plugin catalogues and the last version marker must belong to the same deployment owner, and it is prohibited to stagger the two versions. The lock is fixed. `${REMOTE_BASE}/.deploy.lock`, owner uses unpredictable UUID; Lock shell refreshs own file mtime every 30 seconds, waiting to take over 600 seconds without a heartbeat lock. Once released, it must be compared again with the owner token, and it is forbidden to remove the lock of the late; Host/backend Close to stdin EOF It's the same time. owner-checked cleanup.

`wsl.exe -- bash -lc <command>` I'll go first. WSL Default shell reorganization parameter, directly in part of the command parameter `$lock_dir` / `$owner_token` Maybe. lock-holder The real implementation was empty. lock-holder Scripts must be off-limits. `$` , the eight-digit payload is written to the owner's only temporary script, then executed by the bash; The temporary file is deleted simultaneously at the end of the script and stdin continues to be reserved for release marker. SSH/Docker Reuse the same wrapper, not for WSL The syntax of the fork deployment service.

lock-holder Release is external stdio boundary with the default to wait up to 5 seconds close. We have to go over time. best-effort This time, lock stone. stdin/stdout/stderr \_Other Organiser Do not directly share backend. If deploying the subject fails at the same time as release, the caller must keep two wrong contexts and cannot overwrite the original deployment with rebase timeout.

Lock access is also an external stdio boundary, always waiting for defaults of up to 120 seconds and passing `DeployOptions.deployLockAcquireTimeoutMs` Allows the interface layer to be covered. Deadline From lock-holder Start after successful creation of stream; If there's always no such thing as an acquired marker, even if the other owner continues, heartbetat, this waiter has to destroy himself. stdin/stdout/stderr, remove the bug and throw out acquisition timeout that contains an owner, adeline and stderr abstract. Do not remove the lock of the other owner, or dispossess the entire back that may be shared.

```text
deployServer
  → start remote lock-holder shell
      → mkdir ~/.pixcode/server/.deploy.lock (atomic acquire)
      → write owner UUID + heartbeat
      → emit acquired marker
  → Re-execute checkServerDeployDecision in lock
  → fetch one bounded fresh manifest snapshot
      → GLM SHA decision + release materialize share the snapshot
  → install all selected components + write version markers
  → send owner-scoped release / stdin EOF
      → compare owner UUID → remove only this lock
```

Local upload directories and official development plugin directories must use both the only remote archive and the only extract status catalogue. Only the own of this archive cleans when uploading, depressing or replacing failed archive/staging; Final directory replacement in deploy-root Lock in-house execution. `RemoteDownloadAssetInstaller.installDirectory()` There's only statusing, but it's finally `rm + mv` We're relying on the same thing. deploy-root I can't replace them. install-root transaction lock.

## Unusual, disconnected and restored.

WSL The backend shutdown barrier must first ban a new order and then retrieve all registered child. Anything in `exec()` Once the entrance is closed, cross-reference must be synchronised at the end `spawn()` Ex-checked; Check, spawn and child are registered at the same JavaScript turn and are prohibited `disposeAndWait()` Create new after completion `wsl.exe`. Direct `execFile()` The detection command must also be checked before creating child.

### Shared Host, unexpected exit.

```text
Host/server unexpected close
  → compare pool entry identity
  → mark disposed and remove pool entry
  → cancel idle timer
  → enumerate attached logical sessions
  → emit RemoteSessionClosed for each session
  → existing UI marks affected workspaces disconnected
```

A shared host exit will affect all workspaces with the Pool, which is the default field that is clearly accepted by the shared program. Main creates a new host when re-election opens the workspace; The other group still opens the workspace to which the Host restores attachment. Path/ path for each workspace provider/ Agent Initialization failed to remain independent and does not result in a workspace B failure rolling back to a workspace A.

### Stale continuation

All over. `await` Connections, deploys, attach, timmer and exit consultation check before writing sharing status:

- Manager not entered `shuttingDown`.
- Pool Map still points to the same Hostentry.
- No change.
- logical request/session Not yet cancelled.

Unleashing the resource created by yourself and not transferred when the check failed, release no stone port/connection.

### Error Log

- Host create/ready/idle/reuse/dispose/exit For the low frequency life cycle `info`.
- Deploy lock waiting, connect canceled, IDle predicate changed use `debug` Or one time. `info`, can't press the HF roller.
- Timeout, new callback, new case bus `warn`.
- handshake, deploy, Agent Releasing failed `error`.
- Logs include cool label, generation, remoteSessionId/workspaceKey , code and elapsedMs; Prohibits secret, complete environment and user commands.

## Desktop continuous border with mobile phone

```text
shared WSL Host
├─ desktop attachment
│  └─ clientMode=desktop-continuous
│     └─ direct continuous events; no relay_bridge
└─ mobile attachment
   └─ clientMode=web-remote-replayable
      └─ existing replayable gap/snapshot recovery
```

- Host share only changes process reuse, without changing everything kind.
- Normal desktop WSL Host can't be registered because it's turned into a sharet. `relay_bridge`.
- Cell phone. `/remote` Continue Attach desktop already exists WSL Host, no other independence. WSL session/runtime.
- The cell phone is disconnected; No other reference and no running task workspace/pool I'm sorry, I'm sorry.
- `workspaceIdentity` and `remoteSessionId` It must run through Bridge, snapshot, queue, owner network and cache key.
- owner/lease (a) Continue with the shale run; Not using a shared host instead of a task owner.
- Main does not spell replayable events, nor does it save task stream to support host sharing.

## Docker backend decision-making

This design intentionally does not symmetry for Docker

- WSL The share power is a stable distro + Linux user for current Windows users; Docker target may be a one-time container, mutable container name or different container lifecycle owner.
- There is currently no evidence that multiple Docker workspaces should share a container service graph, nor is there any confirmation by the user that the container should be kept, stopped or deleted after closing the last workspace.
- Quickly apply. WSL/SSH Pool will change the semantics of constainer owner and isolation.

Docker still uses dedicated host but continues to participate in the real window/App/update Shortdown barrier and distose interfaces. To follow up on the sharing of Docker, it is necessary to identify separately the container education, owner, reconstruction and reconstruction volume/workspace Segregation.

## Phased implementation

This design produces only one final spec, but is implemented in three dependencies; Each segment must be operated, tested and rolled back.

### Phase 1: Workspace release and base

- Yes. `releaseWorkspacePreparation()` Create real, dry, and waitable workspace runtime release.
- Patch Agent warm-up Releasing generation/single-flight.
- Introduction Short TTL WSL discovery cache.
- Add to target connection/deploy single-flight.
- Deploy with the only status path and distro/user/install-root lock.

You can retain a dedicated Host after the stage is completed, but close the workspace release can be recovered Agent, the first storm connected to the deploy competition was controlled.

### Stage 2: Window Level WSL Host pool

- Remove or Add WSL Host pool owner.
- Host decoupling with logical session, reuse `AttachServicePort`.
- Add workspace subject, desktop/mobile Quote derivatives and drawing state.
- Add 60 seconds idle TTL..................................................................................................
- Shared Host closes the association in bulk when it is abnormally disconnected.
- # Will share # WSL Hosts Inclusion Window/App/update Full shutdown barrier.

### Phase 3: Operational State Certification and Performance Baseline

- In Real Windows + WSL Windows Host of Environmental Records 1, 3, 5 Workspace PID,`wsl.exe` PID, WSL server PID, Agent PID, RSS And the connection is time-consuming.
- Injection close/reopen@salms: #Father Race, pending confect cancel, Host crash and update teardown.
- Validates the border between desktop continuous and mobile capable.
- The additional global semaphore is assessed only if the running evidence shows different distro and there is still a system lock competition.

## Test Design

### Polity unit testing

- Same as windows, canonical distro and resolved user.
- distro display name case/space click canonicalization to reduce the result.
- Unlike distro, user does not share.
- Different window does not share even the current product limit single window.
- workspacePath, workspaceIdentity and remoteSessionId Not affecting the cool key.
- secret does not enter key or snapshot log.

### Desktop Main Pool Unit Test

- Three times with the key and connect only spawn one Host, and share readies Promise.
- Ready Host returns three different sessions attachmentId/MessagePort.
- Cancel one waiter without affecting the other waiter; All waiter cancellations
- Closes a session only detach, does not destroy the still quoted host.
- Last reference disappears and installs the only 60 seconds timer after no running task.
- TTL Inner connection cancel timer and reset with process.
- TTL Timer when new references appear before expiry no-op.
- Old General timer/exit Callback does not affect the same key as the new host.
- window close/App quit/update Install cancel timer and immediately await Host dissose.
- Rester reload, minimise, tray hide does not trigger.
- Shared Host unexpected exit sends message to all associated sessions.

### Workspace Runtime unit testing

- `releaseWorkspacePreparation` No longer an empty operation and press workspaceKey Release correctly. Agent.
- Same workspace repeats release etc.
- Release with warm-up Do not publish lost owner at the same time Agent.
- Refs=0, immediately when no running task.
- Refs=0, running challenge enters drawing, without interruption.
- refs; recheck after triminal event; No new reference is required.
- Reactivate attach during drawing, without releasing new owner Agent.
- Main does not attend until the old request is finished RPC port.
- Acquire generation invalidates older pending releasing; Status release does not clear new runtime when it arrives.
- acquire ACK Connect explicitly fails when timeout or Host exit does not bypass ACK Enter resume/sendPrompt.
- acquire ACK Successfully but unsuccessfully compensates release of workspace runtime with poor owner.
- Cell phone. shared-host Attach refused to lack an illegal session before moving MessagePort.
- App/window/update Teardown can enter the whole host-level shutdown.
- Please do not delete task/session Durable data.

### Deploy/discovery Unit Test

- More shared success Promise/cache.
- Reprojected Discovery is not permanently cached.
- cache TTL Redetect after expiry and active refresh.
- Version matching skips upload.
- Two installer competes with only the lockholder uploading, waiting for inside the lock to review the version and skipping.
- Stagging path every time; Failed to clear only this status file.
- Stare lock can recover, active lock is not taken.
- Got deploy lock but release close never triggers, 5 seconds after deadline destroys owner stream and returns timeout.
- When the deploy fails with the lock release, the error retains both the deploy situation and the situation situation.
- The first responseer failed in the deadline half-open, and the next deploy will initiate a new request without re-enacting the pending Promise.
- GLM Semantic version is unchanged but valid SHA Reassignment on change and determination of use of the same pinned installation.
- mock climate exists but GLM When files are incomplete, use CDN SHA Decision-making and materialization; Far SHA Read-only when matching, not download GLM artifact.

### Host/server Showdown unit testing

- shared WSL All attachment of Host stops accepting new ones before service RPC.
- workspace release pending/throw Do not prevent remote communication close case.
- stdin EOF Waiting after server/wsl.exe Normal exit.
- Deadline fallback only dealt with back owned child, no triminate distro.
- I'm sorry, I'm sorry, I'm sorry. app-level Dispose and re-use the same Promise.

### Desktop/mobile Border testing

- Desktop WSL Attachment Maintain `desktop-continuous`, not registered `relay_bridge`.
- Mobile phone usage `web-remote-replayable`, Do not create a new independent WSL Host.
- A different workspace than Host snapshot/event/queue/owner No, I'm not.
- Cell phone detach does not accidentally kill an desktop owner or running tsk runtime.

### Real Windows+ WSL Authentication

Each sample must record a time stamp and a paternity. Task Manager's cut-off judgement:

1. Open one. WSL Workspace, Records `wsl.exe`, server, Agent PID and RSS.
2. Open with Window distro/user Second to fifth workspace, confirmed Host/server PID No more. Agent Press workspace to increase as needed.
3. Compared total of dedicated baselines and shared systems RSS The first connection is time-consuming, followed by workspace attach.
4. Close one of the workspaces, confirm that its attachment is gone; No task corresponds Agent Quit in the deadline, Host/server Hold on.
5. Close the workspace while it is running and confirm that the task is not interrupted immediately; post-terminal Agent Released.
6. Close last workspace, confirm 60 seconds Host/server Maintain; TTL Quits after expiry.
7. TTL Reopen workspace, confirm reuse Host/server PID The old timer didn't kill by mistake.
8. TTL Period exits App, confirm no waiting 60 seconds, all PixCode-owned Host/server/Agent Exit within the shutdown deadline.
9. Checks for real windows, updates, renderers reload, minimises, pallet hides.
10. cell phone attach closes desktop tab, authenticate mobile owner maintains runtime; The cell phone is disconnected and entering. draining/idle Decision.
11. Postcrash, condition cancel, decloy fair and stale timer, save logs and PID Evidence.
12. Confirms that distro can continue Running and that the user is not affected by the same distro normal process.

Warehouse mechanical authentication:

```sh
pnpm typecheck
pnpm lint
```

## Observable and performance indicators

Use the same server version, the same distro and the same workspace comparison before and after formal realization:

| Metric                                                 | Expected direction                                                                    |
| ------------------------------------------------------ | ------------------------------------------------------------------------------------- |
| The same number of poor UtilityProcess Hosts           | `N → 1`                                                                               |
| Photo `pixcode-server` Number                          | `N → 1`                                                                               |
| Long-established with pool `wsl.exe` \_Other Organiser | `N → 1`                                                                               |
| Second to fifth workspace attach time                  | It's clearly below the first cold connection, not repeat deploy/server start          |
| Free server RSS                                        | Downsizing N to 1; No cross-version absolute threshold set                            |
| workspace Agent Number                                 | Press active/draining Workspace, not hit Host or review                               |
| Last homeer after closing Host Survive                 | 60 seconds Scheduler tolerance; App Tedown is shutdown deadline instead of 60 seconds |

Logs need to be able to recreate the following time series: create/reuse, Host generation, session attach/detach, workspace draining/release, idle timer install/cancel/fire, owner shutdown override, Host exit.

## Risk and mitigation

| Risk                                  | Mitigation                                                                                                                                |
| ------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------- |
| Shared Host Crashes Increase Impact   | Limit to window+distro+user; Batch notification of association session; Reconnect to workspace independently.                             |
| Old timer post-reuse                  | I'm not sure if you're going to be able to do this, but you're not going to be able to do it.                                             |
| Manual refcount drift                 | Priority logical/mobile (b) The collection of authorities; Indexing for performance allows only atom entry updates and consistency tests. |
| Close Tab Scattered Backstage         | Refs=0 and running into driving; Only after the release of the terminal.                                                                  |
| Draining, forever.                    | Wait normally; Real owner teardtown uses established boundaries shutdown; An abnormal breakline follows the Most exit cleanup.            |
| Shared servicer workspace string data | All key-separated uses `workspaceIdentity` fallback `workspacePath`; End-to-end multiworkspace test.                                      |
| Deploy first installation competition | UNique status+remotelock+lock                                                                                                             |
| Discovery Cache Old                   | Five seconds short. TTL, proactively refreshed/failed, unsettled user/home is the global permanent value.                                 |
| App exited by TTL Delay               | Shutdown first cancel timer, immediately parallel; TTL Never enter exit waiting budget.                                                   |
| Mobile replayable contamination       | reservation clientMode/deliveryKind; desktop WSL Relay_bridge is explicitly prohibited.                                                   |
| Docker is symmetrically symmetrical   | This spec explicitly maintains the data, and confirms the contact owner before the design.                                                |

## Acceptance and inspection standards

- Same window, same canonical distro and Linux user WSL There's only one Host, one server control and one. `pixcode-server`.
- Each logical workspace maintains its independence remoteSessionId, attachment, workspaceIdentity and workspaceKey; Crossworkspace task/session/provider/queue No strings.
- Close the workspace without running tools to release the true match Agent/preparation Runtime, don't stop at empty operations.
- Acquire successful attachment will not leave a workspace runtime or Host attachment without a logical owner.
- Close the workspace that runs the task without immediate interruption; Released after triminal.
- pool zero owner back into 60 seconds idle TTL, TTL Re-use. TTL After that, release with certainty.
- Real close window, App exit and update installed in TTL or running in any state immediately into a boundary shutdown without waiting for 60 seconds.
- Minimize, hide and release without error Host/runtime.
- Consisting with pool only executes once detect/deploy/server start; The first installation/upgrading does not compete for statusing path.
- deploy lock acquire/release And humanist HTTP Request for separate deadline; No external boundary is half-opened without an unlimited lock.
- GLM Resources pressed SHA The content is identified and the same version of the reissue can be correctly updated.
- Desktop WSL Hold `desktop-continuous` None `relay_bridge`; Keep your cell phone. `web-remote-replayable` shared-host attachment.
- Docker keeps dedicated but continues to be covered by application level shutdown barrier.
- Real Windows+ WSL 1/3/5 workspace validation left PID, RSS Evidence of time spent and time released.
- Do not call distro term, without prejudice PixCode WSL User process.
- Tests, `pnpm typecheck` and `pnpm lint` All through.
