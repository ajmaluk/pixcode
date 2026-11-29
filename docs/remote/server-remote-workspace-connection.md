# Server Remote Workspace Connection

> ** Status (2026-09-13)**: `kind:"server"` The company's still there. dev-only The entry point and access to ingress token (main specification § 6.1, § 15, article 5) continues to apply to the description of the Server interface, service attribution and Realtime boundary in this paper. The text says: SSH, WSL Polioization of connections in Host, Docker/Server The process model of using dedicated communication belongs to the old main chain before R3. Current SSH/WSL/Docker Single Server main chain. See you. `docs/architecture/r3-source-server-remote-architecture.md` §4.

## Background

Current Desktop App supported pass SSH / WSL / Docker / Server creates remote workspace. Each BrownerWindow has an independent Windows Host, a local and remote workspace tab in the same window; SSH, WSL Polioization of connections in Host, Docker/Server Use logical session corresponding to dedicated communication. Host, match. workspaceKey It's... service/CLI Spope exposed to renderer, registry does not cross BrownerWindow sharing.

The remote server in Web mode has been exposed `/ws`Pass. `ChannelServer` Take it. `ServiceCollection` Give it to Web UI. This power can be reused to Desktop App, but it's not. SSH Same link for remote: Desktop should not deploy or start a remote runtime, but should connect to a run-off PixCode Server, and manage the workspace, task, file, git and triminal of the server with the Apple interface.

## Objective

- Add a new remote target: `server`, which means the connection is running PixCode Web/HTTP server.
- Desktop App could be like open SSH Opens the same as service jobspace.
- Remote server continues to hold workspace runtime, PixCode session/task, angent runtime, file system, git, terminal and workspace capability status.
- Desktop Locally only holds windows, UI shell, server certificates, connect life cycle and workspace tab/session Tie it up.
- Do not change existing SSH / WSL / Docker remote workspace behavior.
- No Mobile `/remote` . Replayable resume semantics spread to the main continuous link of Desktop App.

## Non-target

- Not Desktop, start new for server remote PixCode Agent runtime.
- Desktopmain is not allowed to resolve or save PixCode task/session/stream Business status.
- No current nudity. `/ws` Production interfaces as long-term exposure to publicly accessible networks.
- The first edition does not promise that local queues will not be lost during the breakout. Disables sending when you break the wire, and reconnect with a remote snapshot alignment.
- Release 1 does not support Desktop App to create a new version SSH / WSL / Docker session embedded in remote server; Server remote only connects to an existing server.

## Process Model

After R1 Server connéctor runs in the only Host window without creating additional connéctor Host process. The remote servicewire condition remains unchanged.

```text
Desktop renderer
  -> RemoteWorkspaceSessionStore
  -> MessagePort
  -> Window Host / remote-scoped attachment
      -> RemoteConnectionRegistry / dedicated server connection
      -> Node WebSocket wss://<server>/ws
      -> SocketProtocol
      -> ChannelClient
      -> RemoteServiceAccess
  -> remote PixCode server
      -> ChannelServer
      -> ServiceCollection
      -> PixCode task/session/agent runtime
      -> remote filesystem / git / terminal
```

Connector stays at Node Host instead of renderer's direct connection because:

- WebSocket Rights Header, System Agent, TLS/Certificates and web diagnostics are better placed in Node side.
- Renderer continues to consume only `IServiceAccessor`, consistent with the existing remote workspace UI structure.
- If you can't do this, you can't do it. RPC frame details and reconnected status machines.

## Connect time series

```text
User selects "Connect server"
  -> renderer validates form
  -> main forwards ConnectRemoteWorkspace to Window Host
  -> Window Host allocates remoteSessionId and creates dedicated connection
  -> connector calls GET /api/server-info
  -> connector opens wss://server/ws with auth
  -> connector creates RemoteServiceAccess
  -> Window Host exposes scoped MessagePort; main transfers it to renderer
  -> renderer registers remote session
  -> UI loads workspace state from remote services
```

Breakline reconnection:

```text
WebSocket close
  -> connector reports disconnected
  -> renderer marks remote workspace disconnected
  -> UI disables send / terminal write
  -> connector reconnects or user clicks reconnect
  -> new ChannelClient is created
  -> renderer re-registers services
  -> UI calls list/read snapshot APIs to converge
```

## RemoteTarget with Workspace Identity

New target type:

```ts
type ServerRemoteTarget = {
  kind: "server";
  url: string;
  name?: string;
  tokenRef?: string;
  workspacePath?: string;
  serverId?: string;
};
```

Identity segregation continues to be governed by existing rules:

```text
workspaceKey = workspaceIdentity?.trim() || workspacePath
```

It's a service remote. `workspaceIdentity` It has to be unified. `buildRemoteWorkspaceIdentity()` constructed in the following format:

```text
remote:server:<serverId>:<workspacePath>
```

`workspacePath` Continue to express only the actual execution path on remote server; Tab Go heavy, session binding, cache key, queue key and persistent key use `workspaceIdentity` Fallback rule.

## Server Interface

Existing `/ws` We can continue to act. RPC The entrance, but with a production level bootstream and rights:

```text
GET /api/server-info
  -> serverId
  -> version
  -> protocolVersion
  -> authRequired
  -> workspaces[]

GET /api/health
  -> ok

GET /ws
  Authorization: Bearer <token>
```

nudity for current deployment validation `/ws` Only for controlled intranets or ad hoc debugging. The production entry must be enabled token or equivalent, and the log cannot record the original token.

## Service attribution

Server remote cannot be fully reused SSH Remote's service Merge policy. SSH There's still a lot of it. app-global State managed by Disktop local authorities; Server remote is more like connecting to a fully run remote end PixCode Examples: workspace/runtime The relevant state shall be that of the server.

Recommended 1st edition:

```text
Local Desktop authority:
  - theme / locale / window state
  - server target list
  - server token credential
  - desktop-only platform actions

Remote server authority:
  - file / git / terminal / file watcher
  - pixcodeTask / pixcodeSession / pixcodeAgent
  - skills / plugins / MCP / commands for remote workspace
  - model provider registry used by the remote runtime
  - workspace-level settings and task/session persistence
```

This needs to be added. `buildServerRemoteWorkspaceSessionServices()` Don't apply it directly SSH It's... `buildRemoteWorkspaceSessionServices()`.

## Realtime Border with Queue

Desktop App still belongs to the Desktop client when connected to server remote:

```text
Desktop server remote:
  clientMode = desktop-continuous
  deliveryKind = continuous
  reconnect recovery = read snapshot / list tasks

Mobile /remote:
  clientMode = web-remote-replayable
  deliveryKind = replayable
  reconnect recovery = mirror gap + snapshot watermark + pendingCommands
```

Release 1 sending policy:

- Connected and task ready: Go directly to the far end `pixcodeTaskService` / `pixcodeAgentService` \_Other Organiser
- Disconected: Disable sending, not a local backlog of renderer queue.
- Running process is held by remote server; Desktop breakline does not kill remote runtime.
- Use remote after reconnecting session/task Snapshot alignment UI.

Send the server desktop separately if the subsequent product requests "Desktop submission during breakup is not lost" host-accepted Common Queue, which does not clearly affect the local Disktop main link.

## UI entrance

Existing Remote Add in Connection dialog `Server` Type, but currently open to local development mode only:

```text
Remote Connection
  - SSH
  - WSL
  - Docker
  - Server
```

Show the boundary:

- Local Vite development startup, or Disktop plain tag `isLocalDevelopmentRuntime = true`: Presentation `Server` Type card.
- production-mode Desktop (including official and preview packages): not displayed `Server` Type card, even if the product environment is configured to `test` And not let go.
- Door disabled only in locally developed run form, not in `PIXCODE_ENV` or the results of the Intranet detection; SSH / WSL / Docker's presentation rules are not affected.

Server table fields:

- Server URL
- Display name
- Token / credential
- Workspace \_Other Organiser `/api/server-info`; If there is no workspace list, lose is allowed.

When the connection is successful, the sidebar is displayed as remote workspace. Breakline state, reconnection button, error log repeats the existing remote workspace UI mode, but the file distinguishes "Server condition" from ""SSH connection".

## Validation plan

- Unit:`ServerRemoteTarget` Schema, workspace structure, URL normalizer, token redaction.
- Unit: contractor host condition machine.
- Unit: service service merge is not misused SSH Merge policy.
- Integration: mock `/api/server-info` + `/ws` ChannelServer, authenticate remote session and read workspace state.
- Integration: UI tag after WebSocket close was reconnected, reread snapshot.
- E2E: Desktop connects to local testserver, sends prompt, task stream normal display.
- Regression: SSH / WSL / Docker remote compliance is not affected.
- Regression: mobile `/remote` Still attach emerging host, no new insemination runtime.

## Current Realization

- `RemoteTarget` / settings snapshot added `kind: "server"`, server token through credential key.
- Server HTTP Add Entry `GET /api/server-info`, return `serverId`, version, protocol version, workspace list and desktop continuous capability tag.
- Desktop host connects existing server via Node WebSocket `/ws`, use `RemoteServiceAccess` Switch. RPC, do not enter SSH/WSL/Docker Back deployment link.
- Disktop servicer remote not enabled `relay_bridge`, maintain desktop continuous semantic; mobile `/remote` The replayable restoration border has not spread to server remote.
- Renderer for server remote server-authoritative service merge; SSH/WSL/Docker Continue to use the old local global service + remote workspace service policy.
- The runtime of Server Remote. Provider Registry maintains server-authoritative; Desktop model configuration page edits only Local Environment, first connected `onlyIfMissing` Provisioning is the only automatic copying portal that does not provide a running Local Server manual sync action.
- UI Remote Connection Wizard has developed a new Server type and URL / Name / token / Default directory field; production-mode Packing does not show that type.

## Issues of openness

- Server remote only allowed HTTPS/WSS It's still open to development. HTTP/WS.
- A server can expose multiple workspaces; Workspace list requires permissions and refreshing strategies, if possible `/api/server-info` Or independence. `/api/workspaces` is defined.
- Whether UX to display current for multiple Disktop Apps when connected to the same server at the same time owner/client Information.
