# Window Level SSH Remote Host shared design

## Feature Summary

| Field                 | Value                                                                                                                                                                                                                                                                                                                                                                                                                     |
| --------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Change                | Desktop SSH "I workspace One" Remote Host is adjusted to " Same Electron window, same SSH Connect Configuration Share One Remote Host".                                                                                                                                                                                                                                                                                   |
| User-visible surfaces | SSH Connections, remote directory selection, remote workspace tab, breaklines and reconnection, Renderer reload, mobile phone `/remote` Enter SSH workspace.                                                                                                                                                                                                                                                              |
| Existing docs         | `docs/architecture/pixcode-code-architecture-overview.md`,`docs/architecture/message-flow.md`,`docs/remote-workspace-session-unified-settings.md`,`docs/ssh-remote-app-global-state-authority.md`,`docs/web-remote-control/web-remote-control-architecture.md`,`docs/web-remote-control/task-realtime-sync.md`,`docs/web-remote-control-task-command-queue.md`,`docs/remote/desktop-remote-session-renderer-reattach.md`. |
| Existing code owners  | `packages/desktop/src/main/desktopRemoteSessions.ts`,`packages/desktop/src/main/desktopHostProcess.ts`,`packages/desktop/src/host/index.ts`,`packages/desktop/src/renderer/src/main.tsx`,`packages/ui/src/store/remoteWorkspaceSessionStore.ts`,`packages/ui/src/root/useRemoteWorkspaceHistory.ts`,`packages/ui/src/root/useRemoteWorkspaceTabLifecycle.ts`.                                                             |
| Out of scope          | WSL/Docker Host Sharing, Cross-Electron Window Sharing, SSH Profile Data Model, Host Level Disconnect UI, Remotely Based in Daemon, App Cold Start Autoreconnection.                                                                                                                                                                                                                                                      |

## Background and current issues

The current Disktop local window creates only one Local Host. A Local Host `PixCodeAgentService` Press `workspaceKey` Manage Multiple Agent process, so multiple local workspace shared host processes in the same window.

SSH Now, remote workspace is different: `createRemoteWorkspaceSession()` Every time, it's new. `remoteSessionId`, fork a new Remote Workspace Host, create a new one. SSH Connect and start a new one at a remote end `pixcode-server`. Even if two workspaces use exactly the same SSH Login configuration and repeat SSH Handshakes, remote environmental detection, resource deployment inspections and server startup.

This is now a combination of three types of identity:

```text
remoteSessionId
  = Renderer RPC routing identity for workspace
  = Main side Remote Host process identity
  = lookup identity for Web Remote Control shared-host attachment
```

Far `pixcode-server` There is no limit in itself to "one process serving only one workspace". It's through. `createLocalServices()` Created `PixCodeAgentService`,`PixCodeSessionService`, tag index and program review state are already pressed `workspaceKey = workspaceIdentity?.trim() || workspacePath` Segregation. What really needs to be adjusted is Desktop Main's. Host/session Life cycle and MessagePort route, not rewrite remote end Agent Agreement.

## Objective

- Use the same standard in the same Electron window SSH Connect multiple remote workspaces of the configuration to create only one Remote Host.
- One share Remote Host has only one. SSH Connect and start only one remote end `pixcode-server`.
- Every workspace continues to be independent. `remoteSessionId`, MessagePort,`workspaceIdentity` and `workspaceKey`.
- Undo only workspace session when closing or removing workspace RPC attachment; Even if the bound number is zero, ready Host still caches to the window closes.
- Host when unexpectedly disconnected, all associated workspaces go into disconnection.
- Reuse the same use in the window when the user initiates a reconnection to any association workspace SSH Configure and still open all workspaces.
- Host level connection failed overall; Path after Host ready, Provider Registry and Agent Initialize workspace independent success or failure.
- Maintain Desktop `desktop-continuous` With a cell phone. `web-remote-replayable` The existing borders.
- Keep workspace remote `workspaceIdentity` The rules of isolation and actuality `workspacePath` Execute syntax.

## Non-target

- Share without Electron Window Remote Host.
- Do Not Modify WSL, Docker's "One Workspace One Host" model.
- Do Not Add SSH Profile ID, does not migrate to the existing historical or documented storage structure of remote workspace.
- Not add visible host level "disconnect" SSH Configure the portal.
- ♪ Don't take the far ♪ `pixcode-server` Change to create a permanent-based damon for listening ports or Unix socket.
- Host poor, Host studies, attachment or `remoteSessionId`.
- Connect automatically when not starting cold at App SSH.
- Do not change App with Agent Between `@pixcode/protocol`.
- Do not change tab, sstream, queue, snapshot, mission, election or owner/lease The syntax of the product.
- No, I don't. task/session/realtime The business status is sinking to Desktop Main or Relay.

## Clarification Log

| Round | Question                                                                                           | User answer                                                                                          | Boundary fixed                                                                                | Follow-up needed |
| ----- | -------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------- | ---------------- |
| 1     | Host Share Range is inside the window or App Global?                                               | Within the same Electron window.                                                                     | Do not share across windows.                                                                  | no               |
| 2     | Last workspace to destroy after closing                                                            | Cache to window close.                                                                               | Ready Host allows zero workspace binding.                                                     | no               |
| 3     | Visible break-up share SSH Does configuration affect all workspaces?                               | Accept all disconnects.                                                                              | Host level disposose will close all associated sessions.                                      | no               |
| 4     | Whether to introduce independence SSH Profile ID?                                                  | Do not include, use standardized connect fields.                                                     | No changes to the configuration and supporting data model will be made during this period.    | no               |
| 5     | `remoteSessionId` Host or Workspace?                                                               | Every workspace maintains its independence `remoteSessionId`.                                        | Adds an internal Host shared dimension without redefinition of the existing session semantic. | no               |
| 6     | Host reconnect a workspace after disconnection does it restore other workspaces in the same group? | Automatically restores all workspaces that are configured within the same window and are still open. | Reconnect by the Host group.                                                                  | no               |
| 7     | Host ready after some workspace initialization failed to roll back?                                | Don't roll back, press workspace independent success or failure.                                     | Transport justice and workspace integration process.                                          | no               |
| 8     | Whether to share at the same time WSL/Docker Host?                                                 | Only SSH.                                                                                            | WSL/Docker Keep the status quo.                                                               | no               |
| 9     | Is the post level separated during this period UI?                                                 | Do not add.                                                                                          | Only window closes, internal dissose, or abnormally broken lines destroys Host.               | no               |
| 10    | Streamlined Host pool/pending connect/attached Is the three-fact-source model acceptable?          | Accepted.                                                                                            | Delete the derivative reverse index and repeat the key.                                       | no               |

## Boundary Decisions

| Boundary              | Decision                                                                      | Includes                                       | Excludes / prunes                     | Source                                 |
| --------------------- | ----------------------------------------------------------------------------- | ---------------------------------------------- | ------------------------------------- | -------------------------------------- | --------------------------------- | ----------------- |
| Shared range          | `(windowWebContentsId, remoteHostKey)` The only sure one. SSH Host.           | Configure workspace with the same window.      | Over the window Host.                 | user                                   |
| Host Life Cycle       | Ready Host Cache to close the window.                                         | Zero workspace's idle host.                    | last-session-close dispose.           | user                                   |
| Session Identity      | `remoteSessionId` Keep pressing workspace independently.                      | Independence RPC Port, cache and mobile route. | Host level share session ID.          | user                                   |
| Workspace Segregation | `workspaceKey = workspaceIdentity?.trim()                                     |                                                | workspacePath`.                       | Agent/provider/task/cache Segregation. | Press only `workspacePath` Match. | project invariant |
| Reconnect             | A workspace is initiated and recovers the same group still opens a workspace. | Host build-up, workspace attachment.           | We'll reconnect manually.             | user                                   |
| Partially failed      | Host ready after press workspace independent.                                 | Provider/path/Agent Initialization error.      | Any failure rolls back together host. | user                                   |
| Remote kind           | Only SSH Get into Host Pool.                                                  | SSH password/private-key/agent auth.           | WSL/Docker.                           | user                                   |
| UI                    | Do not add a new Host level break-off entrance.                               | Existing workspace/tab Behavior.               | New UI and style.                     | user                                   |
| Enduring              | Host Pool Pure Memory.                                                        | Existing workspace history.                    | Host/Profile schema migration.        | design                                 |
| Agreements            | Adjust only the Disktop internal channel/platform Message.                    | Main ↔ Host, Renderer ↔ Main.                  | `@pixcode/protocol`.                  | architecture                           |

## Domain Scope

| Domain                            | Include? | Why it can change behavior                                                                          | Primary sources                                                                                              |
| --------------------------------- | -------- | --------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------ |
| Architecture/process boundary     | yes      | Main, Remote A change in process ownership between Host, Renderer MessagePort and Faraway Server.   | `docs/architecture/pixcode-code-architecture-overview.md`,`docs/architecture/message-flow.md`                |
| Workspace identity/remote runtime | yes      | Host share cannot be weakened `workspaceIdentity/workspaceKey` Segregation.                         | `docs/remote-workspace-session-unified-settings.md`,`docs/ssh-remote-app-global-state-authority.md`          |
| Mobile remote/replayable realtime | yes      | Multiple logical sessions will attach to the same process, and must keep mobile replayable borders. | `docs/web-remote-control/web-remote-control-architecture.md`,`docs/web-remote-control/task-realtime-sync.md` |
| Model/provider/runtime config     | yes      | Registry content is co-sourced, but remote applied review still press workspaceKey.                 | `docs/ssh-remote-app-global-state-authority.md`                                                              |
| Queue/task command                | limited  | Do not change quaue semantics, only verify owner/lease And common roads don't cross the workspace.  | `docs/web-remote-control-task-command-queue.md`                                                              |
| Persistence/index/snapshot        | limited  | Host Pool is not durable, and existing workspace history is compatible.                             | `docs/remote-workspace-session-unified-settings.md`                                                          |
| Conversation/session behavior     | no       | Do not change the content of session messages, command, fork, goal, queue or snapshot.              | existing protocol docs                                                                                       |
| UI shell/theme/locale             | no       | Do not add UI.                                                                                      | user decision                                                                                                |

## High-Risk Cross-Products

| Cross-product                  | Candidate risk                                                          | Handling                                                                                                                           |
| ------------------------------ | ----------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------- |
| Host pool × workspace identity | The same path is different. SSH Host string service.                    | `remoteHostKey` (b) Only decide on the re-use of the process; Carrying on every call workspaceIdentity.                            |
| Host pool × Renderer reload    | A Host reset multiple sessions to overwrite renderer store.             | Each session independent MessagePort and remoteSessionId.                                                                          |
| Host pool × mobile replayable  | Cell phone access to workspace B through session A.                     | Attach, verify it at the same time remoteSessionId, window owner and workspaceIdentity/workspaceKey.                               |
| Host pool × realtime scope     | Host receives events that do not belong to a bound workspace.           | Scope was born and updated in real time from an attached session context.                                                          |
| Host pool × provider registry  | One workspace application revisitation was reused by another workspace. | Remote registry and revision continue to press workspaceKey Storage.                                                               |
| Host pool × cancel             | One connection attempts to cancel the killing of others while waiting.  | I'm sorry, I'm sorry. Only when all the waiters are cancelled and Host still connections will be destroyed.                        |
| Host pool × stale exit         | The old Host outgoing returns and deletes the new Host.                 | Compare current pool before deleting entry/process Object Identity.                                                                |
| Host pool × window lifecycle   | One window closes another window with the key host.                     | pool key mandatory inclusion windowWebContentsId.                                                                                  |
| Host pool × credentials        | Save different passwords with key workspace.                            | Connected Host continues to be reused; The re-establishment of the connection is based on valid evidence provided by the sponsors. |

## Concept Map

| Concept                                    | Why it matters                                                                                  | Source                                                               |
| ------------------------------------------ | ----------------------------------------------------------------------------------------------- | -------------------------------------------------------------------- |
| `createRemoteWorkspaceSession()`           | Now every call is fork for a Host, this is the re-constructing entrance.                        | `packages/desktop/src/main/desktopRemoteSessions.ts`                 |
| `AttachServicePort`                        | Supported for new RPC port exposed to existing `activeServices`, is the basis for sharing Host. | `packages/desktop/src/host/index.ts`                                 |
| `activeServices`                           | A shared mix within Host.                                                                       | `packages/desktop/src/host/index.ts`                                 |
| `createRemoteWorkspaceServiceCollection()` | Group Local app-global Service, remote service and wrapper.                                     | `packages/desktop/src/host/remoteWorkspaceServiceCollection.ts`      |
| `connectRemote()`                          | Once. SSH Backend, remote server stdio with RPC Full connection to clint.                       | `packages/server/src/remote/connect.ts`                              |
| `createLocalServices()`                    | Many workspace service owner of the remote server.                                              | `packages/services/src/node.ts`                                      |
| `PixCodeAgentProcessManager`               | Pressed workspaceKey Reuse/separate Agent Process.                                              | `packages/services/src/pixcode-agent/pixcodeAgentProcessManager.ts`  |
| `remoteWorkspaceSessionStore`              | Renderer press remoteSessionId Register service, press identity/path Tie workspace.             | `packages/ui/src/store/remoteWorkspaceSessionStore.ts`               |
| `webRemoteControlSharedHostAttachments`    | The phone attachment needs to find the shared process from the logical session.                 | `packages/desktop/src/main/webRemoteControlSharedHostAttachments.ts` |
| `TaskRealtimeBus`                          | Host delivery scope, owner/lease The Main side router with the session router.                  | `packages/desktop/src/main/taskRealtimeBus.ts`                       |
| `buildRemoteWorkspaceIdentity()`           | Workspace identity for South + canonical path.                                                  | `packages/ui/src/lib/remoteWorkspaceHistory.ts`                      |

## State Owners

| State / fact                       | Authority                                     | Mirrors / caches                             | Evidence                                |
| ---------------------------------- | --------------------------------------------- | -------------------------------------------- | --------------------------------------- |
| Inside windows SSH Host Exists     | Desktop Main Host pool                        | none                                         | pool entry + child process              |
| Host readiness                     | Host pool entry `readiness`                   | pending connect waiters                      | `Connected`/`Error`/exit                |
| pending connect                    | Desktop Main pending connect map              | UI loading state                             | requestId cancel/result                 |
| logical remote session             | Desktop Main attached session map             | Renderer `sessionsById`, tab remoteSessionId | RemoteServicePort payload               |
| RPC attachment                     | Remote Host attachment map                    | Main session `attachmentId`                  | Attach/DetachServicePort                |
| workspace context                  | Renderer tab/history, bound into Main session | Host realtime scope                          | workspacePath + workspaceIdentity       |
| workspace isolation key            | `resolveWorkspaceKey(context)`                | Agent/task/provider maps                     | workspaceKey                            |
| remote Agent process               | Far `PixCodeAgentProcessManager`              | process lifecycle reports                    | process by workspaceKey                 |
| Provider registry applied revision | Remote workspace runtime                      | UI sync coordinator                          | appliedProviderRevision by workspaceKey |
| task/session/stream state          | Far Agent/session services                    | desktop projection/mobile replay mirror      | protocol events/snapshots               |

## Identity Model

### `remoteHostKey`

Add share pure function:

```ts
buildSshRemoteHostKey(target: SSHConnectOptions | SSHRemoteTargetSnapshot): string
```

Suggested encoding syntax:

```text
ssh:v1:
  normalizedHost
  + effectivePort
  + trimmedUsername
  + authKind(password | private-key | agent)
  + normalizedPrivateKeyPath
```

Rules:

- Post-throwt ASCII lowercase; Port is defaulted `22`.
- Keep case after username trim.
- Private key path uses the secure and sensed vocabulary of the browser: trim, unified separator, clean end segment separator, and regulates the Windows drive letter case. Windows drive root(`C:/`), UNC share root(`//server/share/`) and POSIX root(`/`) Must not be held hostage `..` (a) Eject root handling; Relative path retains unresolved lead `..`,`~` Not considered to be `..` The general directory that dissolves.
- ♪ We're not gonna let it go ♪ `~`, does not call realpath, does not interpret the chain; Main and Renderer must have the same key for the same durable text. The difference in the value path text only produces conservative "no reuse" and does not produce an error reuse.
- Password and the content of the pryvate key passphrase prohibit entry of the key, log or a lasting Host index.
- `workspacePath`,`workspaceIdentity`,`remoteSessionId` Don't go into Key.
- `assetInstallMode` It only affects the first deployment strategy and does not enter the connecting identity.
- `resourcePackages` It's a historical input. Current deployment is ignored, not entering the key.
- `sshConfigAlias` (a) The name is not considered to be an identity; The valid connection field after the current backend is expanded using alias. Re-use the same Host when two valid fields of alias are consistent.

### `remoteSessionId`

`remoteSessionId` Continue to indicate a workspace Renderer/Main Logical route handle:

```text
workspace A -> remoteSessionId A --┐
                                   ├-> shared Remote Host
workspace B -> remoteSessionId B --┘
```

It is no longer equivalent to the Host process ID, but the external semantic remains unchanged.

### `workspaceKey`

All identification/segregation synonyms continue to be used uniformly:

```ts
workspaceKey = workspaceIdentity?.trim() || workspacePath;
```

Continue with actual files, Git, triminal and common cwd `workspacePath`.

## Streamlined state model

Host Pool does not maintain derivatives `sessionIds` or `workspaceKeys` Reverse assembly to avoid multiple-fact-source synchronization.

```ts
type RemoteSshHostReadiness =
  | {
      kind: "connecting";
      promise: Promise<void>;
    }
  | {
      kind: "ready";
    };

interface RemoteSshHostEntry {
  process: ElectronUtilityProcess;
  target: SanitizedSshTarget;
  readiness: RemoteSshHostReadiness;
  taskRealtimeHostId?: string;
}

interface RemoteWorkspaceContext {
  workspacePath: string;
  workspaceIdentity?: string;
}

interface PendingRemoteConnect {
  host: RemoteSshHostEntry;
  context?: RemoteWorkspaceContext;
}

interface AttachedRemoteWorkspaceSession {
  host: RemoteSshHostEntry;
  attachmentId: string;
  context?: RemoteWorkspaceContext;
}
```

Authoritative index:

```ts
sshHostsByPoolKey: Map<`${windowWebContentsId}\0${remoteHostKey}`, RemoteSshHostEntry>;

pendingConnectsByRequestId: Map<string, PendingRemoteConnect>;

attachedSessionsById: Map<
  string, // remoteSessionId
  AttachedRemoteWorkspaceSession
>;
```

Field bound:

- Polkey already contains window and remoteHostKey, value doesn't save again.
- Attached session direct quote Host entry, no new set 2 `remoteHostId` Map.
- Backup process id when you need a process `spawnHostProcess()` Generated `hostId`.
- `workspaceKey` Never give birth to a context, not save a copy.
- Sending to store, grouping, expression, no longer save session `state`.
- `target` Save only without password/privateKeyPassphrase the description of the project; Full secret only for start-up host.
- Low frequency operations such as Host failed, scope update scanned `attachedSessionsById` Derivative Association session/workspace Gather.
- `connectRemote()` Lack of external requestId Generate internal by Main connectAttemptId; Exact cancellation of external use requestId, the old call window level cancels to be compatible by scanning the window.

## Programme comparison

### Scheme A: Main Maintenance Window Level SSH Host Pool (adopted)

Retain existing Remote Host and remote stdio servicer, open host and logical session in Main.

Advantages:

- Directly reuse existing `AttachServicePort` And far away there are many workspace capabilities.
- Do not introduce remote listening ports or Daemon.
- `remoteSessionId`, Renderer store and Mobile route are basically the same.
- Clear scope of sharing, window life cycle and failure domain.

Cost:

- Main needs to manage Host Pool, pending compliance and session attendance.
- Host internal need for visible Decach RPC port.
- UI Interconnector needs to press remoteHostKey Batch recovery.

### Option B: One Window One Remote Broker Host (not used)

Let a local Host process manage more than one SSH Target and multiple Service Colletion.

Reason for non-application: Additional connecting routes, fault isolation and multiple service graph are required in Host to significantly expand process responsibilities and return.

### Option C: Remotely based `pixcode-server` Daemon (not adopted)

Multiple Local Hosts Through Remote socket/port Connect to the same server.

Reasons for non-application: Remote assurance, listening address, version upgrade, orphan process recovery and security design are required, exceeding current targets.

## Component duties

### Shared: SSH Host key

Provision `buildSshRemoteHostKey()` And its regularization, helper. Disktop Main and UI reconnection groups must be duplicated and each is forbidden to collage.

### Desktop Main: Hostpool and logical session

Suggested from `desktopRemoteSessions.ts` I'm taking out the focus. `remoteSshHostPool` Component, responsible for:

- `getOrCreateHost()`
- `reservePendingConnect()`
- `attachSession()`
- `detachSession()`
- `bindSessionContext()`
- `disposeHost()`
- `disposeWindow()`

`desktopRemoteSessions.ts` Continue to be responsible. BrowserWindow/IPC Fit, fit. session-closed Notifications, WSL/Docker Old Paths and Bot/Web Remote Control Bridge.

### Remote Host: Sharing Service Collaction and Attachment review

SSH \_Other Organiser

```ts
InitRemoteSshHost
AttachServicePort { attachmentId }
DetachServicePort { attachmentId }
```

`InitRemoteSshHost` Create Only SSH...to carry out deployment inspections, start the remote end. `pixcode-server` And create a shared Service Collaction. It does not bind the workspace, nor does it use the initialization port as the first special channel for workspace.

After Host ready, all logical sessions go `AttachServicePort`. Host Internal Maintenance:

```ts
attachedServicePorts: Map<string, ExposedServicePortHandle>;
```

`DetachServicePort` The precise release of the ChannelServer, protocol and subscriptions; Repeat detach, etc.

### Renderer/UI: workspace binding reconnected with mass

Renderer, keep pressing. remoteSessionId Registered independently remote services. It is proposed to add a clear platform operation:

```ts
bindRemoteWorkspaceSessionContext({
  remoteSessionId,
  workspacePath,
  workspaceIdentity,
}): void;
```

Call in canonical path and workspaceIdentity After confirmation, Provider Registry Sync and Conected Status Before Submission.

Current session attachment indirect reuse `syncWebRemoteControlWorkspaces`. The call should be made only for visible workspace syncs after this re-engineering, and no longer being a Main session binding.

SSH Connect UI must keep the complete taget entered by the user in this connection process until the existing credential/history Mituation complete. Main sent it back. `RemoteServicePort` Payload and Renderer session store received target; I can't rely on Main anymore. password/privateKeyPassphrase Renderer was shown to complete permanence.

## Life cycle

### First Connection

1. Main Calculator `(windowWebContentsId, remoteHostKey)`.
2. Pool miss, creating connection host entry and fork `InitRemoteSshHost`.
3. And you're gonna have to go to the hospital, and you're gonna have to go to the hospital, and you're gonna have to go to the hospital, and you're gonna have to go to the hospital, and you're gonna go to the hospital, and you're gonna have to go to the hospital, and you're gonna have to go to the hospital, and you're gonna go to the hospital, and you're gonna go to the hospital, and you're gonna go to the hospital, and you're gonna go to the hospital, and you're gonna go to the hospital, and you're gonna go to the hospital, and you're gonna go to the hospital, and you're gonna go to the hospital, and you're gonna go to the hospital, and you're gonna go to the hospital, and you're gonna go to the next, and you, and you're, and you're gonna go to the next, and you, and you, and you're, and you, and you, and you, and you, and you, and you, and you, and you, and you, and you, and you, and you `connectAttemptId = requestId?.trim() || randomUUID()` Registration.
4. Host Create SSH, deploy server, create Service Collaction and return `Connected`.
5. Host environment switch to ready.
6. Main Create new remoteSessionId and attachmentId.
7. Main Send to Host `AttachServicePort`, deliver independence to Renderer `RemoteServicePort`.
8. connect IPC Back remoteSessionId; Renderer waits for the session story to be registered.

### Follow-up with configuration

- Combination Host: Re-use the same reality program, do not repeat.
- Ready Host: Creates a new logical session and attachment.
- The same. remoteHostKey, different Electron windows: different pol key, fork host.

### Workspace context binding

1. The initial session does not have contact for remote directory browsing.
2. Renderer calls distant path and gets canonical workspacePath.
3. Construct using a unified tool workspaceIdentity.
4. Ties context to a dedicated platform operation remoteSessionId.
5. Main Born from the current attached sessions workspaceKey And a collection, updates TaskrealtimeBus scope.
6. UI Re-execut. Provider Registry Sync, Historic Submission and Tab updated.

### Renderer workspace RPC readiness

Renderer must distinguish the workspace profile from the obvious. `local-ready`,`remote-waiting` and `remote-ready`. Local workspace always maintained `local-ready`; Remote workspace only corresponds to `remoteSessionId` Already exists at the Renderer session store, which can be deciphered to the true remote services before entering. `remote-ready`. Only remote tab metadata or reconnecting states remain `remote-waiting`.

`remote-waiting` Allows to continue rendering App shell, sidebar and connection progress during the period, but workspace mode initialization, review/ sessions-index Subscriptions, mission end-of-life notifications sessions-index Listen, listen, listen. MCP Workspace Directory Configure Hydrometry, Draft Config Hydrology and Draft Session Workspace RPC Side effects may not be activated. Brokering agents continue as final cross-border protection and are prohibited from retreating to local base services and from replaying after a cache request. ♪ We're gonna have to go home, we're gonna go home, we're gonna go home, we're gonna go home, we're gonna go home, we're gonna go home, we're gonna go home, we're gonna go home, we're gonna go home, we're gonna go home, we're gonna go home, we're gonna go home, app-global Power must be used, not followed by remote workspace.

The readinacy controls only the Renderer initiates workspace RPC ♪ The time doesn't change ♪ `desktop-continuous`Cell phones. `web-remote-replayable`, owner/lease Or workspace understanding.

### Close Workspace

1. Renderer delete tab and disarm identity/path Map to session.
2. Main delete the logical session.
3. Main release the session RPC Attachment and Mobile shared-host attachments.
4. Main reborn realtime workspace scope.
5. Ready Host stays in the room even without the session.

### Renderer reload

Main still goes through the adhesive logical sessions, creating a new attachment for each session from the same Host. remoteSessionId And workspace context remained the same, the old Attachment was released in a prominent way.

Only restore the process RPC, do not use mobile replayable snapshot/gap Semantics.

### Window Closes

Main remove allpol entry from this window, release all session/attachment, send each host dissose and wait for the existing force-killing drive to finish.

### Remote stdio server exit

SSH Turn off will get far `pixcode-server` Stdin, copy. `end` / `error` Or get the process to receive it. `SIGHUP` / `SIGTERM` / `SIGINT`. Faraway server is inside it. `PixCodeAgentProcessManager` The process owner, therefore, cannot be directly involved in the event. `process.exit()`; It has to stop first. RPC, wait for all workspaces Agent \_Other Organiser

```text
stdin end/error or termination signal
  -> ChannelServer / connection scope stops receiving RPCs
  -> disposeServiceResourcesAndWait()
       -> Agent disposeAndWait() for each workspace
       -> graceful stdin EOF
       -> After timeout, the process tree will be killed.
  -> cleanup completion, failure or overall deadline timeout is logged
  -> process.exit(normal=0, transport/cleanup error=1)
```

The exit must wait: `end`,`error`, transfer signature or repeat event can only be activated once and only called once; cleanup, if you receive another stdin error or termination signal, you will eventually exit the code to upgrade to `1`. cleanup must record its own failure and use it as a tool to help the people. `1` Quits, cannot skip an exit or create unhandled rejection because of the project. The whole... `stopRpc + disposeServiceResourcesAndWait` Shares a default 5-second hard trackline; Deadline must be injectable for testing. When any phase is permanently pending, the server records the current unfinished phase and the deadline, no longer waiting for cleanup Promise, directly to `1` Quit. The deadline timer must keep ref to ensure that it can drive the final exit independently.

This contract belongs only to the remote server process exit without changing the existing local Disktop Host `disposeServiceResourcesAndWait()` The path, it doesn't change. workspaceKey, Desktop continuous or mobile phone replayable syntax.

## Cancel Semantics

- Cancel one waiter for connecting host: delete only the pending condition.
- All waiters for connecting host cancelled and without attached session: destroy host, stop the ongoing upload/deployment.
- Cancel remote directory selection on ready Host: delete temporary logical session, Host to keep cache.
- Ready Host closes the last workspace: Host keeps the cache.
- requestId/connectAttemptId Only in pending confect, not in a long-term state.

## Disconnect and reconnect.

### Host unexpected exit

1. Main Host entry/process Object identity confirmed exit callback still belongs to the current point entry.
2. Find out. `attachedSessionsById` to quote all the sessions of this Host.
3. Send Existing Organisation remote-session-closed Announcements.
4. Release All desktop/mobile attachment.
5. Renderer, clear the tabs. remoteSessionId, preserve the remote target, workspace history and workspaceIdentity.
6. Delete Host Poland.

Delay of the old Host exit/error Revert cannot delete new host with key.

### User Starts Reconnection

1. UI Usage `buildSshRemoteHostKey()` Finds all remote workspace tabs that are in the same window, with key, still open, and fixes the workspace of the user-starter into group initiator.
2. Only loads valid initiator and finishes its logical condition; Host must have been ready when the connect returns.
3. Initiator immediately stops the whole group recovery when the establishment fails and prohibits other workspaces from using their own historical documents to build the same key host.
4. When the initiator succeeds, the rest of the workspace will be restored in parallel; Main Pool creates an independent attachment, without repeating SSH Authentication.
5. Every workspace gets new independence remoteSessionId.
6. Each workspace canonicalize path, bind context, sync Provider Registry and initialize Agent.
7. After the success of the initiator, the initialization of other workspaces remains a failed semantic of independence; Only workspace failed to roll back ready Host or recovered workspace.

If... SSH/RPC The transfer is disconnected during recovery, and the Host level failed, and all associated workspaces failed together.

## Service with Provider Boundary

Share Remote Host creates local mixing only once:

- Local authorities: Setting, Credital, OAuth, Model projecter, usage stats, coding plan, Broadcast, etc.
- Local wrapper: PixCode Task, PixCode Session Repo Wiki and others.
- Remotely achieved: file, Git, triminal, file watcher, Agent, skills, MCP/plugin Sync etc.

Far `pixcode-server` Keep pressing inside. workspaceKey Management:

```text
pixcode-server
├── workspaceKey A
│   ├── Agent A
│   └── appliedProviderRevision A
└── workspaceKey B
    ├── Agent B
    └── appliedProviderRevision B
```

Provider Registry is based on Desktop app-global Configure, but apply and review state still press workspaceKey Independence. A 's sync failed does not mean SSH Host is damaged and cannot clean B's success.

## Realtime and Web Remote Control

### Desktop continuous

- Every one remoteSessionId Use independent MessagePort.
- Multiple MessagePort points to the same Host `activeServices`.
- UI directly subscribes to remote continuous stream, does not spell mobile recovery messages.

### Mobile replayable

The cell phone's still working. Relay/Main Attach already exists

```text
remoteSessionId
  -> attached session
  -> shared Host
  + workspaceIdentity/workspaceKey validation
  -> remote services
```

`attachRemoteWorkspaceSessionHost()` It must also be verified:

- remoteSessionId There.
- The session belongs to the requested window.
- workspaceIdentity It's not empty.
- `workspaceKey === resolveWorkspaceKey({ workspacePath, workspaceIdentity })`.
- The session has been bound. workspaceKey Consistency with request.

Host share does not allow mobile session A to access workspace B. Relay and Main continue to do only forensics, pairing, heartbeats, rpc-frame/app Payload Passage and Attachment Schedule, not held task/session/stream/queue/snapshot Business status.

### TaskRealtimeBus

SSH Host's realtime maintenance field `relay_bridge`. Workspace scope from the current occupied session workspaceKey And they'll be born and use the existing ones `updateHostWorkspaceKeys()` Update.

owner/lease, owner command, pending permission/elicitation/command And stand run, keep pressing. workspaceKey/task/run , do not delete because share Host.

## Endurance and evidence

- Host pool, readinesse, pending connect, attachment and remoteSessionId It's not sustainable.
- App continued recovery from cold startup, non-automatic connection.
- Existing `RemoteWorkspaceSessionEntry` schema remains unchanged, no data migration.
- Existing password/private key key is still saved by workspace history; This period allows duplication with the configuration workspace.
- Batch reconnecting with successful starter this time creates Host, other workspace SSH Authentication.
- Has been ready. password/privateKeyPassphrase (b) The change in content is replaced; Use current starter for the next real connection.

## Log and security

- Full password, privateKeyPassphrase, Authorization/token and complete provider log prohibition.
- Main Long Host entry does not save password or privateKeyPassphrase; Renderer only completes the current connection process. credential/history Holds user input temporarily before the attachment.
- Allows the recording of: the irreversibly summary of Hostkey, existing hostId, remoteSessionId, workspaceKey, status conversion, PID, error code and time-consuming.
- Host Create/ready/exit, window use `info`.
- Recoverable attachment/context/Unique workspace initialization failed `warn`.
- Host connection, handshake, remote server startup not available `error`.
- and stream/event Number of tracers must use service `debug` The production environment does not fall apart.
- SFTP session/write Failed and only recorded once when you can take over `warn` I can't record it. `error` ♪ And then record ♪ `warn`; Failed to read local file or failed exec page `error`.
- New release session, registry review changes, mandatory refreshing or retrying already explicitly requires to be sent Provider For Registry, no call before down `getWorkspaceRuntimeIdentity`. Registry to read after successful application; Only unchanged decisions of the same session, the same review allow detection of the presence of the data. Agent Reconstruction.
- The Registry application continues to return the survey probe `PIXCODE_AGENT_PROVIDER_NOT_READY` (b) Re-encumbering protection once; The error indicates that the application of the repackage is replaced and no longer belongs to the normal cold start path.
- Node `ExperimentalWarning` / `DeprecationWarning` / `Warning` Structure from host to one `warn`; Default stderr/console The path must not be added to the list. `error`.

## SSH Upload capability downgraded

- SSH Backend Initial Priority SFTP, to maintain upload performance and progress behaviour on the normal server.
- First time. `sftp-session` or `sftp-write` After failure, the current backend is marked `exec-upload-only`, the current file is immediately retried by exec page, and the follow-up file is uploaded directly through exec page.
- `local-read` Failure does not mean that you are far away SFTP Capability is not available and cannot be triggered `exec-upload-only`.
- Degradation only exists during the current backend life cycle; New backend will re-detect. SFTP.
- The first downgrading must leave behind a number of categories of failure and errors. `warn`Follow-up exec-only Uploads only keep the normal start, schedule, finish log.

## Dimensions

| Dimension          | Values / equivalence classes                           | Include?       | Reason                                                    |
| ------------------ | ------------------------------------------------------ | -------------- | --------------------------------------------------------- |
| window             | same / different                                       | yes            | Shared borders.                                           |
| remote kind        | SSH / WSL / Docker                                     | yes            | Only SSH Change.                                          |
| SSH key            | same / different                                       | yes            | Host pool primary key.                                    |
| Host readiness     | absent / connecting / ready / exited                   | yes            | And co-opt, cancel, and wrong syntax.                     |
| logical session    | pending / attached / removed                           | yes            | The life cycle of the Attachment.                         |
| workspace context  | unbound / bound                                        | yes            | Directory browsing with verification of the status.       |
| attached count     | 0 / 1 / many                                           | yes            | I'm sorry, I'm sorry, I'm sorry.                          |
| renderer lifecycle | initial / reload / close                               | yes            | port reset with recycling.                                |
| client mode        | desktop-continuous / web-remote-replayable             | yes            | The boundaries cannot be confused.                        |
| failure layer      | Host transport / attachment / workspace initialization | yes            | The whole failed and the partial failed border.           |
| auth               | password / private key / agent                         | yes            | remoteHostKey Equivalent category.                        |
| credential content | same / changed                                         | representative | Secret doesn't go into key, but affects re-establishment. |
| provider revision  | same / independently failed                            | yes            | applied state press workspace.                            |

## Candidate Combinations

| Candidate ID     | State                                                                                                                | Event                                              | Target/surface | Expected guard/effect                                                                                                                                                                                      | Status   |
| ---------------- | -------------------------------------------------------------------------------------------------------------------- | -------------------------------------------------- | -------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | -------- |
| SSH-HOST-POOL-01 | no Host                                                                                                              | connect A then B, same window/key                  | Desktop        | one Host, two logical sessions/ports                                                                                                                                                                       | accepted |
| SSH-HOST-POOL-02 | no Host                                                                                                              | same key in different windows                      | Desktop        | one Host per window                                                                                                                                                                                        | accepted |
| SSH-HOST-POOL-03 | no Host                                                                                                              | two different keys in same window                  | Desktop        | two Hosts                                                                                                                                                                                                  | accepted |
| SSH-HOST-POOL-04 | connecting                                                                                                           | concurrent same-key connects                       | Main           | share readiness promise and one spawn                                                                                                                                                                      | accepted |
| SSH-HOST-POOL-05 | connecting with two waiters                                                                                          | cancel one                                         | Main/UI        | one waiter removed, Host continues                                                                                                                                                                         | accepted |
| SSH-HOST-POOL-06 | connecting with last waiter                                                                                          | cancel                                             | Main/UI        | Host disposed and deployment stops                                                                                                                                                                         | accepted |
| SSH-HOST-POOL-07 | ready, temp session                                                                                                  | cancel directory selection                         | Desktop        | session detached, Host cached                                                                                                                                                                              | accepted |
| SSH-HOST-POOL-08 | ready, two workspaces                                                                                                | close A                                            | Desktop/mobile | detach A only; B remains usable                                                                                                                                                                            | accepted |
| SSH-HOST-POOL-09 | ready, one workspace                                                                                                 | close last workspace then reopen same key          | Desktop        | Host stays idle and is reused                                                                                                                                                                              | accepted |
| SSH-HOST-POOL-10 | ready Hosts                                                                                                          | close window                                       | Main           | dispose all Hosts in that window                                                                                                                                                                           | accepted |
| SSH-HOST-POOL-11 | ready, two sessions                                                                                                  | renderer reload                                    | Desktop        | reattach two independent ports to same Host                                                                                                                                                                | accepted |
| SSH-HOST-POOL-12 | ready, two sessions                                                                                                  | Host/SSH exits                                     | Desktop/mobile | both sessions close and tabs disconnect                                                                                                                                                                    | accepted |
| SSH-HOST-POOL-13 | disconnected group                                                                                                   | reconnect A                                        | UI/Main        | A and B restored through one new Host                                                                                                                                                                      | accepted |
| SSH-HOST-POOL-14 | Host ready                                                                                                           | B provider/path init fails                         | UI/service     | A stays connected; B shows failure                                                                                                                                                                         | accepted |
| SSH-HOST-POOL-15 | shared Host, A/B                                                                                                     | phones attach A and B                              | mobile         | same process, isolated sessions/identities                                                                                                                                                                 | accepted |
| SSH-HOST-POOL-16 | session A bound to key A                                                                                             | attach with identity B                             | mobile         | reject identity mismatch                                                                                                                                                                                   | accepted |
| SSH-HOST-POOL-17 | A/B registry sync                                                                                                    | same registry revision                             | remote server  | applied state independently keyed                                                                                                                                                                          | accepted |
| SSH-HOST-POOL-18 | attached set changes                                                                                                 | bind/unbind workspace                              | realtime       | TaskRealtime scope equals derived union                                                                                                                                                                    | accepted |
| SSH-HOST-POOL-19 | WSL/Docker                                                                                                           | open multiple workspaces                           | Desktop        | existing session-per-host behavior                                                                                                                                                                         | accepted |
| SSH-HOST-POOL-20 | ready or reconnecting                                                                                                | credential content changes                         | SSH            | ready Host reused; new Host uses current credential                                                                                                                                                        | accepted |
| SSH-HOST-POOL-21 | Back SFTP write/session Failed                                                                                       | Uploading multiple resources on a continuous basis | SSH deploy     | First resource fallback; Follow-up resources are directly available; Only one downgrade is recorded.                                                                                                       | accepted |
| SSH-HOST-POOL-22 | New session and project review not synchronized                                                                      | Synchronise Workspace app-global state             | UI/Host RPC    | Skipping decisionless. pre-probe; Apply registry, then do it successfully. post-apply identity probe                                                                                                       | accepted |
| SSH-HOST-POOL-23 | remote tab activated but servicees are not registered                                                                | Renderer workspace side effect ready to start.     | UI             | Status as `remote-waiting`; Conversion, Job Notification sessions-index and MCP Waterworkspace. RPC Call numbers are 0, servicees are registered only once; Local workspace continues to start immediately | accepted |
| SSH-HOST-POOL-24 | Multiple remote tabs `workspacePath` Same,`workspaceIdentity` Different, only one of them has been bound             | Renderer parsing workspaces services               | UI             | A tab with an intentity can only be hit. `remoteSessionId` or precise mapping of the environment; Keep accurate map when missing `remote-waiting`, it is forbidden to borrow another endpoint by path      | accepted |
| SSH-HOST-POOL-25 | Local tab with remote tab `workspacePath` Same, remote path index bound live session                                 | Renderer resolves local workspace services         | UI             | Local tab must use base servicees if remote metadata is not available, and use only path remote endpoint is prohibited                                                                                     | accepted |
| SSH-HOST-POOL-26 | Web Remote Control Entry with remote `workspaceIdentity` It's from Tab. `remoteSessionId` Not filled back or expired | Renderer parsing remote target session             | UI/mobile      | I'm not sure if I'm going to be able to do this. Bomb layer only receives registered resolution and it is forbidden to overwrite unvalidated session or press path to borrow another endpoint              | accepted |

## Pruning Decisions

| Decision ID    | Pruned combinations                        | Guard/invariant                                    | Product reason                                  | Representative coverage        |
| -------------- | ------------------------------------------ | -------------------------------------------------- | ----------------------------------------------- | ------------------------------ |
| SSH-POOL-PD-01 | same key across windows shares Host        | pool key includes window id                        | Window-level failure and life-cycle isolation   | SSH-HOST-POOL-02               |
| SSH-POOL-PD-02 | WSL/Docker use Host pool                   | remote kind must be SSH                            | Control of regression during this period        | SSH-HOST-POOL-19               |
| SSH-POOL-PD-03 | all workspaces share one remoteSessionId   | session remains workspace-scoped                   | Keep the existing route/cache/mobile syntax     | SSH-HOST-POOL-01               |
| SSH-POOL-PD-04 | last session closes Host                   | ready Host survives zero binding                   | Raise the experience of opening workspace again | SSH-HOST-POOL-09               |
| SSH-POOL-PD-05 | any workspace init failure rolls back Host | Host ready separates transport from workspace init | Avoiding failed proliferation                   | SSH-HOST-POOL-14               |
| SSH-POOL-PD-06 | persist Host/Profile identity              | Host pool is runtime-only                          | Do not expand configuration migration           | cold-start compatibility tests |
| SSH-POOL-PD-07 | app cold start auto-connect                | restored tabs remain disconnected                  | It wasn't built in the backstage. SSH           | existing persistence tests     |
| SSH-POOL-PD-08 | new disconnect UI                          | no UI in scope                                     | Focus Process Model                             | no UI diff                     |
| SSH-POOL-PD-09 | mobile creates independent remote runtime  | shared-host attachment invariant                   | Relay/Main \_Other Organiser                    | SSH-HOST-POOL-15/16            |

## Accepted Cases

| Case ID          | Setup                                                                                                          | Action                                      | Assertions                                                                                                                                                                                                           | Evidence layers           | Status  |
| ---------------- | -------------------------------------------------------------------------------------------------------------- | ------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------- | ------- |
| SSH-HOST-POOL-01 | Same window, none Host                                                                                         | Workspace that connects to key in turn A/B  | Only once; A/B sessionId and attachmentId Different; A remote sserver                                                                                                                                                | unit + process/log        | planned |
| SSH-HOST-POOL-04 | Host connecting                                                                                                | Two connects in parallel.                   | connect/deploy/handshake Just one time.                                                                                                                                                                              | unit                      | planned |
| SSH-HOST-POOL-05 | Two pending waiter                                                                                             | Cancel one of them requestId                | Another one continues to be successful; Host does not dissose                                                                                                                                                        | unit                      | planned |
| SSH-HOST-POOL-06 | Sending waiter                                                                                                 | Cancel requestId                            | Connecting Host by dispossess; Upload/deployment stopped                                                                                                                                                             | unit + runtime log        | planned |
| SSH-HOST-POOL-08 | A/B attached                                                                                                   | Close A Tab                                 | Host only detach A; B file/task RPC Success                                                                                                                                                                          | unit + integration        | planned |
| SSH-HOST-POOL-09 | The last one, workspace attouched                                                                              | Open again with key workspace after closing | Host PID No change; No new SSH handshake                                                                                                                                                                             | unit + manual SSH         | planned |
| SSH-HOST-POOL-11 | A/B attached                                                                                                   | renderer reload                             | A/B Original remoteSessionId Restart to the same Host process                                                                                                                                                        | unit + renderer harness   | planned |
| SSH-HOST-POOL-12 | A/B running                                                                                                    | Simulation SSH/backend close                | Two. session-closed; Two tab clears. remoteSessionId; Polentry delete                                                                                                                                                | unit + fault harness      | planned |
| SSH-HOST-POOL-13 | A/B Disconnected, open still                                                                                   | Yes, ace, click reconnect.                  | A host creation; A/B New sessions; Tie each other up.                                                                                                                                                                | UI/Main integration       | planned |
| SSH-HOST-POOL-14 | Host recovered                                                                                                 | Injecting B provider/path init failure      | A connected; B failed; Host Reservations                                                                                                                                                                             | UI/service integration    | planned |
| SSH-HOST-POOL-15 | A/B Attached, same host                                                                                        | Moveile Open Separate A/B                   | Two. shared-host Attachments point to the same problem; workspaceKey No string                                                                                                                                       | unit + web remote harness | planned |
| SSH-HOST-POOL-16 | Session A binding effect A                                                                                     | Mobile uses identity B attach A             | returns information mismatch, no port created                                                                                                                                                                        | unit                      | planned |
| SSH-HOST-POOL-17 | A/B Use same programvider snapshot                                                                             | Separated.                                  | Two at the far end. workspaceKey It's all been recorded; Failure to Independence                                                                                                                                     | service integration       | planned |
| SSH-HOST-POOL-22 | New session, application review                                                                                | Synchronization                             | The first operation is update; And then it was only once.                                                                                                                                                            | UI unit                   | covered |
| SSH-HOST-POOL-23 | Remote tab with identity, no registered services                                                               | Mount List pane/Workspace pane              | Data layers are not mounted during waiting; Register and bind the session only once; Mount locally immediately                                                                                                       | UI hook/component         | covered |
| SSH-HOST-POOL-24 | The path to 115, localhost, and jumpserver are all three remote tabs `/root`, only 115 binding live session    | Parsing workspaces for three different tabs | One hundred and fifty-five hits on your own session; The other two returned. remote-waiting, do not start with 115 Host sessions-index/provider/task RPC; Old remote tab without identity still allows path fallback | UI resolver unit          | covered |
| SSH-HOST-POOL-25 | local `/root` with remote `/root` Also exists, path index points to remote session                             | Anticipating local tab workspace services   | Back local/base Route, missed session                                                                                                                                                                                | UI hook unit              | covered |
| SSH-HOST-POOL-26 | Web remote-controlled entrance into localhost information and invalid/lost session, 115 path index still alive | Open the remote-controlled layer.           | Copy that, localhost effect; Only session after validation received from the shell layer, no invalid session or 115 session                                                                                          | UI component unit         | covered |
| SSH-HOST-POOL-18 | A attached, and B attach, and A detach.                                                                        | Update context                              | Realtime scope `{A}`,`{A,B}`,`{B}`                                                                                                                                                                                   | unit                      | planned |

## Matrix Backfill

| File                                                         | Change                                                                                                        |
| ------------------------------------------------------------ | ------------------------------------------------------------------------------------------------------------- |
| `docs/architecture/pixcode-code-architecture-overview.md`    | Update SSH Remote Host as in-window press remoteHostKey Share.                                                |
| `docs/architecture/message-flow.md`                          | Update Multiworkspace to Share Host/server The MessagePort and stdio stream.                                  |
| `docs/remote-workspace-session-unified-settings.md`          | Description separated workspace history from runtime Hostpol.                                                 |
| `docs/ssh-remote-app-global-state-authority.md`              | Description of a Host more workspace registry content co-source, application status still press workspaceKey. |
| `docs/web-remote-control/web-remote-control-architecture.md` | Update multiple logical sessions attach SSH Host binding.                                                     |
| `docs/web-remote-control/task-realtime-sync.md`              | Most workspace scope is derived from and collected from an attached session.                                  |
| `docs/remote/desktop-remote-session-renderer-reattach.md`    | Updates the "session host" re-shows as "logical session attachment".                                          |

## Test Design

### Shared Unit Test

- Most case, blank and default port standardization.
- username saves case and first-end blanks are removed.
- password/privateKeyPassphrase Content changes do not enter key.
- password/private-key/agent authKind Differents create different key.
- privateKeyPath Differents create different key.
- A different name but a valid field produces the same as key.

### Desktop Main Unit Test

- SSH-HOST-POOL-01 And then to 13, 18, 19, 20.
- state Host export does not delete new intry.
- Could not close temporary folder:%s
- Strictly segregated from key across windows.
- Not SSH Keep calling old. create/dispose Path.

### Remote Host Unit Test

- `InitRemoteSshHost` No workspace context or Renderer service port.
- Service Collaction is created only once.
- Multiple attachment exposed to the same Service Colletion.
- Detach accurately release the target handle; Unknown/ Duplicate ID etc.
- Host release release all attachment, service, realtime Bridge and SSH connection.
- First time SFTP session/write Follow-up upload of the same backend is no longer called after failure SFTP, and only one downgrade warn.
- provider-not-ready RPC Use the expected log level with Node Warning, without creating duplicate.

### Renderer/UI Unit Test

- Turns off remote tab calling detach session, does not destroy host.
- The same remoteHostKey The open disconected tabs are divided into a recovery group.
- Different keys, different windows or closed workspaces do not enter the recovery group.
- Keeps a successful tab when the batch recovery part fails.
- Provider Registry syncs each workspace session separately.
- A different path to endpoint tab to keep when an exact map is missing `remote-waiting`, cannot use path to borrow connected endpoint; Only old data for identity allows path fallback.

### Web Remote Control Unit Test

- SSH-HOST-POOL-15/16.
- Only the release of the session.
- Host justice releases all mobile objects under this host.
- Disktop continuous and mobile replayable deliveryKind Do not replace each other.

### Service Integration Test

- Same remote Service Colletion against two workspaceKey Initialize Independence Agent.
- Provider I'm sorry, but I'm sorry, but I'm sorry. workspaceKey Segregation.
- task/session/file/terminal Request to always use the call parameters workspacePath/workspaceIdentity.

### Authentication on Real Runtime

Use Real SSH macOS/Linux Host:

1. Opens two remote directories in the same window with the same configuration.
2. Process monitoring confirmed only one local. SSH Remote Host PID.
3. Long-range confirmation is only one match. `pixcode-server` and can press two workspaceKey Start Independence Agent.
4. Two workspaces to execute file, Git, triminal, task and Provider Operation.
5. Close one workspace, confirm another normal and host PID No change.
6. Close the last workspace and open the same configuration directory to confirm no new SSH Shake hands/server PID.
7. Termination SSH/server Confirm that two workspaces are broken together.
8. Click reconnect to a workspace to confirm that two still open workspace through a new post.
9. Cell phone access to two separate workspaces, confirmed. task/stream/permission No strings.

Warehouse mechanical authentication:

```sh
pnpm typecheck
pnpm lint
```

## Risk and mitigation

| Risk                                          | Impact                                                      | Mitigation                                                                                                          |
| --------------------------------------------- | ----------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------- |
| A Host malfunction has more impact, workspace | Disconnect with Configure Workspace                         | (a) Clarify the post level failure field; (a) Batch reconnection; Do not share across windows.                      |
| Attachment not released                       | Subscriptions/RAM leaks during long life cycle of idle host | attachmentId + DetachServicePort + dispose-all Test.                                                                |
| session/context/Host Multiple index drift     | seriality, scope error                                      | Three-fact-source model; workspaceKey/sessionIds/workspaceKeys Based on needs.                                      |
| stale process callback                        | New Host was wrongly cleaned                                | Compare cool before deleting entry/process Object Identity.                                                         |
| Provider Status Error Sharing                 | Workspace using the wrong model configuration               | Accessed visit with continued press workspaceKey.                                                                   |
| I'm sorry, mobile attachment.                 | Crossworkspace task/data Exposure                           | remoteSessionId + window + workspaceIdentity/workspaceKey Four over-check.                                          |
| idle SSH Appropriation of resources           | Keep the window connected while it's alive                  | This is the confirmed UX selection; (b) Consolidated recovery by closing the window; This period does not apply.    |
| workspace-scoped Credential                   | Save multiple passwords with configuration                  | Accepted in the current period, avoid introduction Profile/migration; Follow-up independently designed SSH Profile. |

## Order of application

1. Before you realize and test `remoteHostKey` Pure function.
2. The Main Host Pool and the streamlined state model are then implemented without altering UI behaviour.
3. Will SSH Host init decorates with a logical session attachment and fills with detach.
4. Access to the session context specific binding and realtime scope.
5. Adjusts the life cycle of tab closes, renderer reloads and Host justice.
6. Could not close temporary folder:%s
7. Return to Mobile shared-host attachment, owner/lease And provider sync.
8. Updates the architecture fact files and performs complete validation.

Every stage must be maintained. WSL/Docker The old path is run and the cell phone is not allowed in the middle. `/remote` Switch to independent runtime.

## Implementation Notes

- `buildSshRemoteHostKey()` Accept running time together SSH target and Endurance SSH snapshot; Password snapshot through. `passwordCredentialKey` extrapolate auth kind, secret content does not enter key.
- Renderer only keeps the complete target in the first-interconnected pending directory Map or reconnect call pad; Main `RemoteServicePort` I don't know what you're talking about, but I'm not sure what you're doing. credential/history Delete the provisional reference immediately after the status has been completed.
- Canonical path and independence `BindRemoteWorkspaceSessionContext` IPC Tie, and verify the session as initiated IPC It's... webContents;`syncWebRemoteControlWorkspaces` No longer do the same thing as binding the entrance.
- Host Attachment `attachmentId`; Close/reload `DetachServicePort`, mobile short attachment can still trigger the same recovery by MessagePort close.
- It's not changed. It's not changed. owner/lease or deliveryKind Agreement.
- Restoring first with the host batch, confirming sharing with host ready before restoring the rest of the workspace in parallel; Only the workspace that the user clicks will be activated, and the group of workspaces that recovers from the backstage will not compete.
