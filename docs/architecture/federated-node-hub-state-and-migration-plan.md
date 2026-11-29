# Federated PixCode Node / Hub State and Migration Plan

## Status

- Document status: architecture draft, awaiting product decisions.
- Scope: the same Desktop or Browser Web simultaneously managing the local machine and multiple PixCode Lite / Server Nodes.
- This document plans the unified process model, communication stack, state authority, task aggregation, extension capabilities, and legacy data migration; it does not modify existing product code.
- Confirmed upper-level architecture boundaries:
  - Desktop UI and Browser Web are both unified UIs.
  - The TUI is a Node-local capability and does not serve as a cross-remote UI.
  - SSH / WSL / Docker handle bootstrap, discovery, and transport; the business protocol ultimately connects to the same Node Runtime.
  - Mobile `/remote` is a remote UI attachment of the existing Hub and does not independently create a Node runtime.
  - Desktop `desktop-continuous` and Browser / Mobile replayable continue to keep distinct delivery semantics;
    the target state further splits Browser and Mobile into different trusted connection roles.

## Feature Impact Brief

### Change Layers

| Layer         | Changes in this plan                                                                                                                                  |
| ------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------- |
| option-source | The model catalog becomes account-level desired configuration; Skill / Plugin / Subagent candidates become the target Node's actual capabilities.     |
| draft-default | New-task model defaults come from the account-level model Profile; existing Sessions keep using their own runtime configuration.                      |
| validation    | Before creation and sending, validate the target Node's model and credential readiness; extension operations validate the target Node's capabilities. |
| commit-effect | Task / Session commands route only to the task's source Node; the Hub does not execute business commands.                                             |
| persistence   | Introduce stable Node / Workspace identities, cross-node view configuration, Hub catalog caches, and a migration ledger.                              |
| recovery      | Multi-Node cursors, node offline states, topology changes, dual-database migration, and legacy identity aliases all need recovery protocols.          |

### Current Facts

1. Task list persisted rows come from each endpoint's `tasks-index.sqlite`, while Session runtime and bodies remain authoritatively held by the CLI
   Session Store. The current UI pulls each endpoint's active / pinned / archived in full,
   then merges, sorts, and trims in the renderer.
2. `PixCodeTaskListQuery` has only `limit` and no cursor; the current "show more" still re-reads the complete prefix.
3. Custom groups are currently stored in a single `tasks-index.sqlite`'s
   `task_groups / task_group_members / task_group_view_node_orders`, with ordering being the user's explicit order,
   not time order; the current Grouped view explicitly does not aggregate remote endpoints.
4. The App model configuration authority file is `~/.pixcode/v2/config.json`. Current Provider metadata, Base URL, and
   custom API Keys are still mixed in the same configuration / registry snapshot.
5. SSH / WSL currently have mixed authority:
   - Files, Git, Terminal, Agent, Task, Skills, and Plugins are on the remote;
   - Settings, Credential, and Model Provider are on Desktop;
   - The Subagent settings service is still on Desktop, but the remote CLI runtime actually reads remote definitions and state, so the source of truth is split.
6. Legacy SSH Task data actually lands in two databases on the target machine:
   - `~/.pixcode/v2/tasks-index.sqlite`
   - `~/.pixcode/cli/db/db.sqlite`
7. The legacy SSH workspace key format is:

```text
remote:ssh:<host>:<port>:<username>:<workspacePath>
```

Connecting to the same target machine via different hostnames, ports, usernames, or SSH aliases forms different keys.

8. Although SSH / WSL / Docker already reuse
   `IRemoteBackend -> deployServer -> connectRemote -> pixcode-server`, process reuse and reclamation remain inconsistent:
   - SSH: shares a Host within the same window and SSH identity, usually kept until the window closes;
   - WSL: shares a Host within the same window and distro / user, using workspace generations and a 60-second idle TTL;
   - Docker: each remote session has an independent Host, and closing the session reclaims the whole runtime.
9. Current SSH / WSL / Docker start a foreground stdio `pixcode-server`. It is lifecycle-held by the Desktop Host,
   listens on no long-term port, and connection EOF or Host exit triggers Server and Agent cleanup.
10. Current PixCode Lite uses `entry-http.js` to create a different long-term HTTP / WebSocket Server; it and the stdio Server
    both call `createLocalServices()`, but entry points, authentication, connection reuse, and lifecycle remain two separate sets.
11. Current Mobile `/remote` attaches through the relay to the Desktop window's existing Local / Remote Host; the relay and Desktop main
    only pass through `rpc-frame` and attachment control and own no task / session / stream / queue / snapshot.

### Invariants That Must Be Preserved

1. The business truth of Task / Session / Stream / Queue / Snapshot lives only on the task's source Node.
2. The Hub, relay, and Desktop main hold no conversation business state.
3. Global Task identity can no longer use `taskId` alone; at minimum use:

```text
GlobalTaskRef = { nodeId, workspaceId, taskId }
```

4. `workspacePath` is used only for IO and display on the target Node and cannot continue to carry cross-machine permanent identity.
5. An existing Session's provider / model / thought remain authoritatively held by that Session runtime; account model configuration provides only
   the catalog, defaults, and new-Session seeds and cannot batch-rewrite historical Sessions.
6. Node-local Skill / Plugin / Subagent must not be disguised by a union of multiple nodes' candidates as "available for the current task".
7. Mobile `/remote` sees only Nodes the paired Hub has connected or cached; it cannot bypass the Hub attachment to directly create
   a Node runtime.
8. The UI must not declare a trusted `clientMode` itself; Desktop continuous and Browser / Mobile replayable must all be
   injected by the Hub / Node attachment based on the authenticated connection role.
9. SSH / WSL / Docker bootstrap is responsible only for "reaching the Node" and must not own workspace, Agent, or conversation
   lifecycles.

## Target Architecture

```text
                         Account Control Plane
                  ┌────────────────────────────────┐
                  │ Model Profile                  │
                  │ Credential policy / bindings   │
                  │ Federated Task View Profile    │
                  └───────────────┬────────────────┘
                                  │ revision sync
                  ┌───────────────┴────────────────┐
                  │                                │
          Browser Web on A                  Desktop UI on C
                  │                                │
             Federated Hub A                  Federated Hub C
             ┌────┴────┐                    ┌──────┼──────┐
             │         │                    │      │      │
          Node A     Node B               Node A Node B Node C
             ▲
             │ local/in-process
          TUI on A

Mobile /remote
  -> relay
  -> Hub C attachment
  -> connected Node A / B / C
```

Constraints:

- The Hub connects only to the Node plane and does not recursively connect to another Hub, avoiding loops, duplicate aggregation, and identity ambiguity.
- Browser Web's Hub lives in the Lite / Server process it connects to; Desktop's Hub is an app-wide independent process supervised by Electron Main and
  shared by multiple windows, belonging to no per-window Host.
- The Node is the authority for local workspace, task, session, file, git, terminal, resource, and extension inventory.
- The Account Control Plane is a logical interface implementable by the PixCode account service, a self-hosted sync service, or an offline local Profile;
  cloud implementation details are not hardcoded into Node RPC.

## Unified Process and Communication Model

### One-Sentence Model

```text
Desktop / Browser / Mobile UI connect only to the Hub
TUI connects only to the local Node
Hub connects only to Nodes
Node holds local business services and workspace runtimes
Node lazily starts the PixCode Agent by workspaceKey
SSH / WSL / Docker are only bootstrap + tunnel adapters
```

The goal is not to stuff everything into one process, but to have different deployment forms reuse the same set of logical roles and protocol contracts.

### Logical Roles

| Role                       | Count and location                                               | Responsibilities                                                                                                           | Explicitly not responsible for                                                                          |
| -------------------------- | ---------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------- |
| UI Client                  | Desktop Renderer, Browser Web, Mobile Web                        | Display the unified Node / Workspace / Task view and submit user intent                                                    | Holds no business authority, does not SSH directly, does not start Agents directly                      |
| PixCode Hub                | One per Desktop instance; one per Lite Web origin                | Node registry, connection management, Task Summary aggregation, offline catalog cache, account Profile sync, UI attachment | Does not execute file commands, does not assemble conversations, does not own queue / stream / snapshot |
| PixCode Node               | One stable instance per target machine, WSL distro, or container | Workspace Registry, file/git/terminal, Task Index, Resource Store, Agent manager, extension inventory                      | Does not aggregate other Nodes and does not recursively act as a remote Hub                             |
| PixCode Agent              | At most one main chat runtime per active workspaceKey            | Session, V4 CommandInbox, projection, stream, permission, tool, model runtime                                              | Does not manage cross-Node connections or UI layout                                                     |
| Bootstrap / Tunnel Adapter | One short-lived connector per SSH / WSL / Docker connection      | Install, upgrade, discover the Node, and establish a byte tunnel to the Node endpoint                                      | Does not create a second ServiceCollection and does not store business state                            |
| Relay                      | External optional infrastructure                                 | Authentication, pairing, heartbeat, and opaque frame pass-through between Mobile and the Hub                               | Does not parse Node / task / session and does not perform replayable snapshots                          |
| Account Control Plane      | Account service, self-hosted service, or offline implementation  | Model Profile, Credential policy, Federated View revision                                                                  | Does not carry real-time conversations                                                                  |

### Desktop Process Model

```text
Desktop machine C
┌─────────────────────────────────────────────────────────────────────┐
│ Electron Main                                                       │
│ - windows, native APIs, process supervision, MessagePort distribution                      │
│ - owns no Node registry / task / session                             │
│                                                                     │
│ ├─ Renderer Window 1 ─┐                                             │
│ ├─ Renderer Window 2 ─┼─ MessagePort ──> App-wide PixCode Hub Process │
│ └─ Mobile relay ──────┘                         │                    │
│                                                ├─ local connector   │
│                                                ├─ direct WSS        │
│                                                ├─ SSH tunnel        │
│                                                ├─ WSL tunnel        │
│                                                └─ Docker tunnel     │
└────────────────────────────────────────────────┼────────────────────┘
                                                 │
                         ┌───────────────────────┼──────────────────────┐
                         ▼                       ▼                      ▼
                      Node A                  Node B                 Node C
```

The target state no longer creates a business Remote Host per window for each SSH / Docker workspace. Desktop main supervises only one
app-wide Hub; multiple windows and Mobile attachments all reuse the Hub's Node connection pool. Each UI attachment
still has an independent connection / subscription scope and cannot share delivery buffers through physical connection reuse.

Desktop local capabilities are also accessed through the same Node contract:

```text
Desktop Hub
  -> discover an existing local Node daemon
  -> if none exists, Main supervises starting an embedded Node Process
  -> MessagePort / named pipe / loopback socket
  -> Local Node Core
```

The Node data directory must have a single-owner lock. If the user has already started a Node for the same data directory through PixCode Lite,
Desktop must reuse it and cannot start a second SQLite / Agent owner.

### PixCode Lite / Browser Web Process Model

```text
pixcode-lite serve
┌──────────────────────────────────────────────────────────────┐
│ Lite Supervisor                                              │
│ ├─ Node Core / Node Process                                  │
│ │   ├─ Workspace Registry / Task Index / Resource Store      │
│ │   └─ Agent A / Agent B ...                                 │
│ ├─ Hub Core / Hub Gateway                                    │
│ │   ├─ local Node A connection                               │
│ │   └─ remote Node B / C connections                         │
│ └─ HTTP Gateway                                              │
│     ├─ /                 Web static assets                         │
│     ├─ UI <-> Hub endpoint                                   │
│     └─ authenticated Hub <-> Node endpoint                   │
└──────────────────────────────────────────────────────────────┘
        ▲                                  ▲
        │ same-origin WSS                  │ HTTPS/WSS
   Browser Web on A                   Desktop Hub C
```

Lite can expose only one port externally, but roles inside the port must be separated:

```text
Browser UI role  -> Hub endpoint
Remote Hub role  -> Node endpoint
Admin/bootstrap  -> limited Node discovery / pairing endpoint
```

The same HTTP listener does not mean the same permissions. A Browser session cookie cannot automatically gain trusted Hub-to-Node permissions;
Desktop Hub needs an independent token, mTLS, or a one-time capability.

The MVP can place Node Core, Hub Core, and the HTTP Gateway in one Node.js process to reduce installation complexity, but must use
independent service collections, identities, and lifecycle interfaces. Processes can be split later without changing the protocol.

### Mapping from Current Entry Points to Target Entry Points

| Current implementation                    | Current semantics                                                          | Target migration                                                                          |
| ----------------------------------------- | -------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------- |
| `entry-http.ts -> createLocalServices()`  | The Lite HTTP process directly holds Node services                         | Extract Node Core; add an independent Hub Gateway on the same listener                    |
| `/ws`                                     | Browser connects directly to Node services with fixed replayable           | Browser connects to the Hub endpoint instead; the Hub routes to local / remote Nodes      |
| `/ws/host`                                | Desktop Node Host connects directly to the Node with a one-time capability | Keep as the Hub-to-Node trusted endpoint and extend stable identity and reconnection      |
| `entry-stdio.ts -> createLocalServices()` | SSH / WSL / Docker start a business Server per connection                  | Migrate to a bootstrap / tunnel shim; business logic lives only in the stable Node daemon |
| per-window Remote Host                    | Window-level SSH / WSL pools, Docker dedicated                             | app-wide Hub connector pool                                                               |
| Desktop Main mobile bridge                | Relay frames connect to some window's existing Host                        | The relay device transport connects to a Hub logical attachment                           |

Current Browser Web reads only one `PIXCODE_SERVER_WORKSPACE` and cannot manage a dynamic workspace catalog; ordinary Web
also cannot fully handle long-text temporary attachments. The target Hub / Workspace Registry and Resource Store must complete these contracts first
before cross-Node Web management opens; the UI entry point cannot simply be displayed.

### TUI

The TUI is a local client of the Lite / Node installation package and does not participate in cross-Node aggregation:

```text
TUI on A
  -> local socket / in-process adapter
  -> Node A
  -> workspace Agent
```

It can reuse the Node API and V4 conversation protocol, but provides no SSH management entry point and does not serve as another machine's Hub.

### One Binary, Multiple Roles

The recommendation is to ultimately ship the same runtime with subcommands distinguishing roles:

```text
pixcode node serve       # long-term Node daemon
pixcode node connect     # only a stdio <-> local Node socket byte bridge
pixcode hub serve        # independently runnable Hub Gateway
pixcode lite serve       # supervises local Node + Hub + Web static entry
pixcode tui              # local UI, connects directly to the local Node
```

`pixcode node connect` does not call `createLocalServices()` and does not start an Agent; it is only a transport shim for when SSH / WSL / Docker
cannot forward the local socket directly.

### Authority and Transport Are Orthogonal

`ssh`, `direct URL`, or `local socket` describe only how to reach the Node and cannot continue to implicitly decide model, credential, and settings authority.

```text
Transport:
  local | direct-wss | ssh-tunnel | wsl-tunnel | docker-tunnel

Authority profile:
  account-managed
  hub-attached-compat
  node-standalone
```

- `account-managed`: the account Model Profile is the desired configuration, and the Node uses its own credential binding / lease.
- `hub-attached-compat`: denotes only the already-retired historical Desktop Registry distribution scheme, not a current compatibility mode.
- `node-standalone`: an offline or self-hosted Node uses its local Profile / vault.

The same Node switching from an SSH tunnel to direct WSS must not thereby change its task, workspace, model, or extension identities.

## Communication Stack

### Protocol Layer and Carrier Layer Separation

```text
Business layer
├─ Hub Protocol
│  ├─ Node registry / connection status
│  ├─ federated Task Summary query
│  ├─ account profile / view profile
│  └─ route(GlobalWorkspaceRef / GlobalTaskRef)
├─ Node Service Protocol
│  ├─ workspace / file / git / terminal / task index
│  ├─ extension inventory / readiness
│  └─ resource begin / chunk / commit
├─ PixCode Protocol V4
│  ├─ command ACK / query
│  ├─ conversation / sessions-index / workspace-config topic
│  └─ snapshot / delta / gap recovery
└─ Bootstrap Protocol
   ├─ install / upgrade / discover
   └─ NodeId / version / capability / endpoint

Unified RPC / frame layer
└─ @pixcode/rpc IMessagePassingProtocol + typed runtime schema

Transport adapter
├─ MessagePort
├─ local socket / named pipe
├─ HTTPS + WSS
├─ SSH direct-tcpip / stdio tunnel
├─ WSL stdio tunnel
├─ Docker exec stdio tunnel
└─ mobile relay acknowledged rpc-frame
```

"SSH sends roughly the same content as WS" should be realized as: both carry completely identical Node RPC / V4 frames,
rather than maintaining another set of service methods in SSH code. WebSocket is one carrier; SSH / Docker stdio
is likewise only a carrier. Business schema, connection scope, command idempotency, resource protocol, and recovery semantics must be identical.

### Recommended Transport per Link

| Link                              | Physical Transport                                   | Logical protocol                    | Default delivery                  |
| --------------------------------- | ---------------------------------------------------- | ----------------------------------- | --------------------------------- |
| Desktop Renderer -> Desktop Hub   | Electron MessagePort                                 | Hub RPC                             | `desktop-continuous`              |
| Browser Web -> Lite Hub           | same-origin WSS                                      | Hub RPC                             | `browser-replayable`              |
| Mobile -> Hub                     | WSS relay + acknowledged opaque `rpc-frame`          | Hub RPC                             | `mobile-remote-replayable`        |
| Desktop / Lite Hub -> direct Node | authenticated WSS                                    | Node RPC + multiplexed V4           | Decided by the logical attachment |
| Hub -> local embedded Node        | MessagePort / named pipe / local socket              | Node RPC + multiplexed V4           | Decided by the logical attachment |
| Hub -> SSH Node                   | Socket frames inside the SSH tunnel                  | Completely identical to direct Node | Decided by the logical attachment |
| Hub -> WSL Node                   | stdio connector -> distro local socket               | Completely identical to direct Node | Decided by the logical attachment |
| Hub -> Docker Node                | `docker exec -i` connector -> container local socket | Completely identical to direct Node | Decided by the logical attachment |
| Node -> Agent                     | child-process stdio NDJSON                           | PixCode Protocol V4                 | Node-internal connection          |

`browser-replayable` and `mobile-remote-replayable` can reuse the same replayable algorithm but must keep distinct
client roles, avoiding mixing Mobile pairing, Hub attachment, and Browser same-origin permissions into one mode.
During migration they can map to the existing `web-remote-replayable`.

### One Physical Node Link, Multiple Logical Attachments

The Hub and the same Node need only a few physical connections, but physical reuse cannot swallow existing connection isolation:

```text
Hub C == one authenticated physical link ==> Node A
          │
          ├─ attachment d1
          │   role=desktop
          │   profile=continuous
          │   connectionId=node-assigned-1
          │
          ├─ attachment b1
          │   role=browser
          │   profile=replayable
          │   connectionId=node-assigned-2
          │
          └─ attachment m1
              role=mobile-remote
              profile=replayable
              connectionId=node-assigned-3
```

Each logical attachment must independently own:

- `connectionId`
- subscription registry
- buffer / saturation state
- fragment assembly
- resync flight
- permission / elicitation visibility

The Node accepts only attachment roles opened by an authenticated Hub; a UI payload cannot directly specify `clientMode`. The MVP can first open an independent WebSocket per
attachment and add physical multiplexing after the contract stabilizes.

The Hub only routes frames and manages connections; conversation seq, snapshots, queues, and command lookup
remain authoritatively held by the source Node / Agent.

## SSH / WSL / Docker Bootstrap and Tunnels

### Unified Sequence

```text
Hub Connector        Bootstrap Adapter          Target Node
     |                       |                       |
     |-- detect/install ---->|                       |
     |                       |-- install/upgrade --->|
     |                       |-- ensure daemon ----->|
     |                       |<-- bootstrap result --|
     |<-- NodeId/endpoint ---|                       |
     |                                               |
     |==== authenticated Node Protocol over tunnel ==|
     |-- hello(nodeId, protocol range, role) -------->|
     |<-- capability / bootId / workspace registry --|
     |-- open logical attachment -------------------->|
     |<== Node RPC / V4 / resource frames ===========>|
```

The bootstrap result contains at least:

```ts
interface NodeBootstrapResult {
  nodeId: string;
  bootId: string;
  nodeVersion: string;
  protocolRange: { min: number; max: number };
  capabilities: string[];
  endpoint: {
    kind: "loopback-tcp" | "unix-socket" | "named-pipe" | "direct-url";
    address: string;
  };
  connectionChallenge: string;
}
```

`connectionChallenge` can be exchanged only for a short-lived Hub-to-Node capability and cannot become a long-term plaintext credential.

### SSH

```text
ssh2
  1. Upload/upgrade the unified Node runtime
  2. Start or discover pixcode node serve
  3. The Node listens only on remote loopback
  4. ssh2.forwardOut builds the direct-tcpip tunnel
  5. The same Node frames as direct WSS run over the tunnel
```

If the target environment cannot use direct-tcpip, execute `pixcode node connect` to purely forward SSH stdio to the Node local
socket. The old `entry-stdio.ts -> createLocalServices()` is retained for only one migration cycle and is not the long-term architecture.

### WSL

```text
wsl.exe ... pixcode node connect
  -> Unix socket inside the distro
  -> persistent Node daemon
```

Windows localhost forwarding differences then affect only the adapter, not Node RPC. The WSL distro is not terminated when the Desktop
window closes.

### Docker

```text
docker exec -i <container> pixcode node connect
  -> Unix socket inside the container
  -> persistent Node daemon
```

If the container already explicitly exposes and protects a Node HTTPS / WSS port, the Hub can connect by direct URL; otherwise the exec
tunnel is the default and the user is not required to rebuild the container to add `-p`. The Node lifecycle follows the container, and workspace / Agent lifecycles are decided by the unified
`WorkspaceLeaseManager`, no longer restarting the whole Server per UI session.

### Manually Installed Lite / Headless Node

After the user starts it with `pixcode lite serve` or `pixcode node serve`:

- Browser Web connects to the local Hub endpoint;
- Desktop connects to the Node endpoint on the same port by direct URL;
- The local TUI uses the local socket;
- When SSH / Docker bootstrap discovers the same NodeId, it reuses it directly and does not start a second runtime.

Connection URLs, SSH aliases, Docker container names, and WSL distros enter only the `ConnectionProfile`, not the Node /
Workspace / Task permanent identities.

## File and External Resource Transfer

Long text automatically converted to files, dragged-in images, and arbitrary external resources must all go through the same target Node Resource Store:

```text
Desktop / Browser / Mobile bytes
            |
            v
Hub route(GlobalWorkspaceRef)
            |
            v
Node resource/begin
  -> resource/chunk*
  -> resource/commit
            |
            v
ResourceRef { nodeId, workspaceId, resourceId, sha256, mediaType, size }
            |
            v
The prompt carries only the ResourceRef
            |
            v
The target Node materializes / streams it to the workspace Agent
```

Rules:

1. A UI local path can never be sent directly to a remote Agent.
2. The Hub does not land resources as business-authoritative files; it only streams routing and maintains transfer progress.
3. The Node validates length, hash, quota, and the target workspace lease before `commit`.
4. A ResourceRef must contain `nodeId + workspaceId`, preventing mistaken reuse across Nodes.
5. After a connection interruption, resume by upload id / committed chunks; base64-ing a whole large file in conversation RPC is forbidden.
6. Long-text temp files, screenshots, dragged images, and browser `File` objects share the same API.
7. The Node generates the Agent-readable local path or byte stream; the CLI does not perceive whether the original file came from Desktop, Web, or Mobile.

When Browser A manages Node B, the resource path is therefore
`Browser A -> Hub A -> Node B Resource Store`, not writing Node A's temp path into the prompt.

## Mobile Remote Controller

### Architectural Position

Mobile is the Hub's remote UI attachment:

```text
Mobile Browser
  -> external relay
  -> selected Hub device transport
  -> Hub node registry / router
  -> existing Node logical attachment
  -> source workspace Agent
```

The target state converges the relay device transport and shared attachment manager into the Hub Gateway. Desktop main
retains only QR codes, windows, and process scheduling; the Lite Hub can also register a relay device role after the user explicitly enables it.

### Capability Boundaries

- Mobile can browse Nodes A / B / C known to the Hub and the aggregated Task Summary.
- When Mobile opens a Task, the Hub creates a `mobile-remote-replayable` logical attachment to the source Node.
- Mobile disconnects, refreshes, or relay reconnects rebuild only the attachment and do not stop the Hub, Node, or Agent.
- The relay continues to see only opaque `rpc-frame`s; replay / gap / snapshot live at the Node / Agent and Mobile UI ends.
- In the first phase, Mobile cannot install Nodes, enter SSH credentials, or start new SSH / WSL / Docker bootstraps.
- When an existing Hub connection is offline, Mobile sees only a stale summary; whether the Hub may automatically reconnect under a pre-authorized profile is an independent product policy.
- Mobile commands enter the same source Agent `CommandInbox` as Desktop / Browser commands; no mobile queue is added.

### Difference from Browser Web

```text
Browser Web:
  same-origin WSS -> Lite Hub -> one or more Nodes

Mobile Remote:
  relay WSS -> paired Hub -> one or more Nodes
```

The two can render the same UI components and both use replayable delivery, but their authentication, entry points, and connection owners differ.

## Lifecycle and Fault Boundaries

```text
UI attachment lifetime       = page / window / Mobile bridge
Hub lifetime                 = Desktop App or Lite Hub service
Tunnel lifetime              = one physical Hub-to-Node connection
Node daemon lifetime         = node-level, independent of UI and tunnels
Workspace lease lifetime     = attachment + running task + policy / idle TTL
Agent lifetime               = workspaceKey-level, managed by the Node WorkspaceLeaseManager
Conversation lifetime        = Agent session store, equal to no process connection
```

The following must hold:

1. Closing one UI tab releases only its own logical attachment.
2. Browser refresh / Mobile reconnect does not restart the Node or Agent.
3. After a Hub crash and restart, recovery comes from the Node registry, Task Summary, and V4 snapshots; private business logs are not replayed.
4. An SSH tunnel disconnect does not immediately kill the Node daemon; whether the Agent continues is decided by the running task / lease policy.
5. Container stop, WSL shutdown, or machine power-off changes the Node `bootId`; the Hub must invalidate old attachments /
   subscriptions / cursors and re-handshake.
6. Node shutdown first stops new commands, closes attachments, and waits for the Agent process tree and database checkpoint,
   then exits.
7. Temporary unavailability of the Account Control Plane, relay, or Hub cannot damage Node-local Task / Session data.

### Security Boundaries

- The Node listens by default only on loopback / Unix socket / named pipe; public addresses require explicitly enabled TLS and token / mTLS.
- UI tokens, Hub-to-Node capabilities, bootstrap credentials, and account credentials use different audiences.
- The Node assigns `connectionId` and injects the delivery profile based on the authenticated role.
- The Hub stores only Connection Profiles and revocable credential references and does not write SSH passwords or API Keys into the task catalog.
- Direct URLs, SSH tunnels, and relays must all perform protocol version and capability negotiation.
- Resource uploads, terminal, file writes, bootstrap, and account Secret distribution are authorized separately and cannot rely solely on "connected to the Node".

## State Scopes

| Scope      | Authoritative data                                                                                                                    | Sync semantics                                                                                |
| ---------- | ------------------------------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------- |
| account    | Provider / Model metadata, display order, default model, global most-recent explicit model tuple, optional cross-device grouped views | Revisioned; all Hubs / Nodes of the same account converge                                     |
| credential | API Keys, OAuth tokens, Coding Plan keys, runtime headers                                                                             | Separated from metadata; uses E2E sync, Node-local vault, or short-lived leases per policy    |
| hub/device | Node connection profiles, connection status, UI layout, persisted offline catalog cache                                               | Device-local; cannot become Task / Session authority                                          |
| node       | Actual Plugin installations, user Skill / Subagent, toolchain, Node capabilities, runtime cache                                       | Independent per machine; can be explicitly copied, never automatically unioned or overwritten |
| workspace  | In-repo `.pixcode/*` / `.agents/*`, workspace extensions, project settings                                                            | Lives in the target Node's workspace; propagated naturally by Git / the filesystem            |
| session    | Current provider / model / thought / mode, messages, queue, owner, stream, permission                                                 | Only in the Node runtime executing that Session                                               |

## Model Configuration

### Target Split

The historical `PixCodeProviderRegistrySnapshot` once contained both metadata and raw secrets; that snapshot chain has been deleted. The multi-Node
target design must still keep desired configuration, Credential Binding, and execution-time Lease as three independent chains:

```text
Account Model Profile
  ProviderCatalogSnapshot
  - provider / model / capability / baseURL / order / defaults
  - metadataRevision
                  │
             ▼
Node Runtime Binding
  - providerId / modelId / metadataRevision
  - credentialBindingId
                  │
                  ▼
Credential Plane
  - encrypted Node secret or short-lived credential lease
  - audience = nodeId + workspaceId + sessionId
  - credentialRevision / expiry / revocation
```

Suggested types:

```ts
interface ModelProfile {
  profileId: string;
  revision: string;
  providers: ProviderMetadata[];
  defaultModelRef?: string;
  lastExplicitSelection?: {
    modelRef: string;
    thoughtLevel?: string;
  };
}

interface NodeModelReadiness {
  nodeId: string;
  profileRevision: string;
  providers: Array<{
    providerId: string;
    status: "ready" | "missing-credential" | "unsupported" | "stale";
    reason?: string;
  }>;
}
```

Rules:

1. All ends display the same `ModelProfile`.
2. Nodes report readiness separately; "configuration is the same" and "the target Node can already execute" are not mixed into one field.
3. Before creating a Session, the Node must first apply the target Profile revision, then resolve the default model.
4. Existing Sessions keep their own provider / model / thought; opening a historical Session does not write back global preferences.
5. When the target Node lacks credentials, creation / sending is blocked by default with a clear repair entry point, without silently switching to a model available on another machine.
6. The current Desktop-attached SSH practice of "distributing the complete registry and raw secrets together" serves only as a migration-period compatibility path;
   the new protocol distributes only catalog revisions and credential bindings / leases.

### Awaiting Decision

- Whether custom API Keys must support cross-device E2E encrypted sync:
  - Recommended: Provider metadata syncs strongly; Secrets support account E2E sync and allow Provider-level Node-local settings.
  - Simplified scheme: all Secrets are Node-local; model catalogs are then identical across ends, but readiness may differ.

## Skill / Plugin / Subagent

### Product Semantics

1. Extension inventory is queried by `nodeId + workspaceId` and cannot use the union of all Nodes as the current task's candidates.
2. When the current task comes from Node B:
   - Composer / Slash command / Agent picker use B's capabilities;
   - Skill / Plugin / Subagent edits in Settings are also submitted to B;
   - Node A / C installation states cannot affect B's runtime.
3. The global settings page needs a Node selector; an "all nodes" matrix can be provided, but the matrix is for comparison only and cannot serve as an execution catalog.
4. User-level Skill / Plugin / Subagent are Node-local.
5. In-repo workspace Skill / Subagent are discovered with the checkout on the target Node.
6. "Copy to other nodes" is an explicit action requiring preview, target selection, and conflict handling; no background automatic sync.
7. A Subagent profile references the account Model Profile's model ref, but the profile file and enabled / override
   state still belong to the Node or Workspace.

### Current Implementation Gaps

- SSH / WSL Skills / Plugins already use remote services.
- The SSH / WSL Subagents settings service still points to Desktop local, while the runtime reads remote files; this UI / runtime split
  must be eliminated before the unified architecture.
- The Plugin `workspace` field has not yet formed complete workspace isolation semantics and cannot be directly treated as the target design being complete.

## Session / Task Aggregation

### Do Not Pull All Session Bodies

The Hub aggregates only Task Summaries; after the user opens a task, the snapshot / conversation page is read from the source Node.

```text
Node A sorted TaskSummary page ─┐
Node B sorted TaskSummary page ─┼─ Hub k-way merge ── unified task list
Node C sorted TaskSummary page ─┘

select {nodeId, workspaceId, taskId}
  -> route to origin Node
  -> subscribe continuous / replayable
  -> on-demand session snapshot and rows
```

### New Query Protocol

```ts
interface FederatedTaskQuery {
  kind: "timeline" | "workspace" | "pinned" | "archived";
  sortBy: "created" | "updated";
  search?: string;
  workspaceIds?: string[];
  pageSize: number;
  cursor?: string;
}

interface NodeTaskSummaryPage {
  nodeId: string;
  taskIndexRevision: string;
  sessionIndexRevision: {
    logEpoch: string;
    seq: number;
  };
  items: TaskSummary[];
  nextCursor?: string;
}
```

The protocol requires every Node to use exactly the same total order. The global tie-break must include
`nodeId + workspaceId + taskId` and cannot continue to assume `taskId` does not collide across endpoints.

### Separate Running from History Pagination

The recommendation is to split volatile running tasks out of the history cursor:

```text
Bounded, real-time, complete running overlay
                 +
Stable keyset-paginated terminal / history rows
```

Current sort semantics are preserved:

- Running tasks are pinned to the top as a whole;
- Within running, order by `createdAt DESC`, then by global Task ref;
- Non-running:
  - created: `createdAt DESC, updatedAt DESC, GlobalTaskRef`
  - updated: `updatedAt DESC, createdAt DESC, GlobalTaskRef`

A history-page cursor binds at least:

```text
queryHash
topologyEpoch
nodeId -> taskIndexRevision / sessionIndexRevision / shardCursor
after -> primaryTime / secondaryTime / GlobalTaskRef
```

When the node set or a revision changes, return `cursor-stale` and refresh, without silently skipping items.

### Cross-Machine Time

The MVP can keep using `createdAt / updatedAt` with the global Task ref as the stable tie-break; this guarantees determinism only
and cannot eliminate machine clock drift.

The long-term recommendation is to add:

```text
ActivityStamp = { physicalMs, logical, nodeId }
```

Legacy data migrates to `{ updatedAt, 0, nodeId }`. Nodes exchange clock diagnostics at handshake, and severe drift is marked in the UI;
the Hub's message-receipt time cannot be used to tamper with historical creation times.

### Offline

The current renderer cache is not persisted. The Federated Hub needs a read-only materialized catalog:

- key: `GlobalTaskRef`
- content: Task Summary, membership, tombstone, source revision, lastSeenAt
- When a Node is offline, display stale / offline
- The offline catalog allows browsing summaries only; opening bodies, sending, stop, permission, and other commands must wait for the source Node to come online
- After the Node returns, converge incrementally by revision / tombstone

## The "Grouping" View

### The Two Groupings Must Not Be Mixed

1. Workspace grouping: derived from `GlobalWorkspaceRef`, with tasks still paginated by time.
2. User custom "groups": UI organization data whose ordering comes from explicit `sortOrder`, not Task time.

### Recommended Authority

Cross-Node custom groups cannot directly union each Node's `task_groups`. The recommendation is for the account-level
`FederatedTaskViewProfile` to hold them singly:

```ts
interface FederatedTaskViewProfile {
  revision: string;
  groups: Array<{
    groupId: string;
    title: string;
    color: string;
    sortOrder: number;
  }>;
  members: Array<{
    groupId: string;
    task: GlobalTaskRef;
    sortOrder: number;
  }>;
  topLevel: Array<
    | { type: "group"; groupId: string; sortOrder: number }
    | { type: "task"; task: GlobalTaskRef; sortOrder: number }
  >;
}
```

All members and top-level nodes must persist explicit order; the new architecture can no longer rely on the client scanning everything and filling order with
`max + 1000`.

Therefore:

- Timeline does not need to pull everything; it uses Node pagination + Hub k-way merge.
- Custom Groups first read the lightweight View Profile, then batch-fetch Summaries from the corresponding Nodes by visible `GlobalTaskRef`.
- The Group pagination cursor uses `viewRevision + groupId + sortOrder + GlobalTaskRef`.
- When a Node is offline, members are retained and shown as offline summaries, without automatic removal from the Group.

### Awaiting Decision

- Whether Web on A and Desktop on C must share completely identical custom Groups / manual order:
  - Recommended: account-level sync, identical across all UIs.
  - Optional: Hub-device-local, with each UI able to have a different layout, but no longer satisfying strict "unified grouping".

## Identity Model

### Goals

```text
NodeId       = a UUID generated once and persisted in the Node data directory
WorkspaceId  = a stable UUID in the Node Workspace Registry

GlobalWorkspaceRef = { nodeId, workspaceId }
GlobalTaskRef      = { nodeId, workspaceId, taskId }
```

- Node URLs, hostnames, SSH aliases, ports, and usernames are connection routes, not NodeIds.
- `workspacePath` is a mutable attribute of the Workspace Registry, not the WorkspaceId.
- `remoteSessionId` remains a short-lived handle of some Hub attachment and does not enter global identity.
- SSH / WSL / Docker / direct URL adapters translate the legacy `workspaceIdentity` into the
  Node-local WorkspaceId at Node ingress; the Node database must not produce multiple Task sets because of differing access methods.

A progressive MVP can first use the Node-internal normalized path as the canonical workspace key, but RPC must introduce
`WorkspaceRef` first, leaving room to upgrade to a stable WorkspaceId.

### Stable NodeId Prerequisites

The current HTTP serverId may fall back to the hostname, and the SSH stdio hello has no serverId either. Before migration:

1. Generate and persist a UUID in the Node data directory.
2. HTTP, SSH stdio, WSL, and Docker bootstrap handshakes return the same NodeId.
3. The Hub detects duplicate NodeIds; after a VM clone, two machines must not be silently treated as the same Node.
4. Provide a "claim old Node" flow on reinstall, without automatically merging by hostname.

## Legacy Data Migration

### Migration Surface

```text
Target Node
├─ ~/.pixcode/v2/tasks-index.sqlite
│  ├─ tasks
│  ├─ task_group_members
│  ├─ task_group_view_node_orders
│  ├─ task_group_workspace_bootstraps
│  ├─ automations
│  └─ automation_runs
├─ ~/.pixcode/cli/db/db.sqlite
│  └─ session.workspace_id
├─ ~/.pixcode/v2/sessions/<legacyWorkspaceHash>/
├─ workspace config / provider isolation hash directories
└─ Hub / Desktop lastWorkspaceSession and connection credentials
```

`messages / parts / todos / targets` and the like are associated through `session_id` and need no workspace key changes.

### Alias and Ledger

Ship the compatibility layer first, then move data:

```text
workspace_registry(
  workspace_id,
  canonical_path,
  ...
)

workspace_alias(
  alias_key,
  workspace_id,
  source_kind,
  verified_node_id,
  created_at
)

migration_run(
  migration_id,
  source_alias,
  workspace_id,
  phase,
  error,
  updated_at
)
```

When an old client continues to send `remote:ssh:*`, the ingress alias must first resolve it to the canonical workspace;
otherwise the old client will write the legacy key again after migration.

### Idempotent Saga

The two SQLite databases cannot transact across databases, so migration must be recoverable:

```text
prepared
   -> task_index_done
   -> session_store_done
   -> files_and_settings_done
   -> verified
```

1. `prepared`
   - Obtain the stable NodeId via handshake;
   - Accept only exact legacy aliases provably belonging to the current Node;
   - Validate the identity path against the in-row workspace path;
   - Make consistent backups of the two WAL databases separately;
   - Write the alias and migration ledger.
2. `task_index_done`
   - Merge `tasks`, synchronously updating scalar columns and `meta_json`;
   - Update group members;
   - Parse and rewrite top-level `node_key` in old and new formats;
   - Update the bootstrap workspace key while retaining existing `group_id`, titles, colors, and order;
   - Update automations / automation runs;
   - Do not delete the legacy alias.
3. `session_store_done`
   - Update only the exact `session.id`s in the migration manifest;
   - Simultaneously validate `directory == canonicalPath` and `old workspace_id == source alias`;
   - Whole-table updates by directory are forbidden.
4. `files_and_settings_done`
   - Copy / alias legacy hash directories and verify first, without moving or deleting the original directories;
   - Change `lastWorkspaceSession` to GlobalWorkspaceRef;
   - Move SSH addresses and authentication information to the Connection Profile, no longer mixed into workspace identity;
   - Do not copy, delete, or record plaintext secrets because of the Task identity migration.
5. `verified`
   - Every Task list row can open its corresponding Session;
   - Group, pin, archive, deleted, unread, and automation all reconcile;
   - Cold start, local Web, TUI, and Desktop remote use the same WorkspaceRef;
   - Retain legacy aliases and backups for at least one version cycle.

### Conflicts

When the same `taskId` appears under the same canonical workspace:

1. Identical Session content digests: treat as the same Task and merge shell metadata.
2. Different Session content: must not overwrite; write a migration conflict, retain both, and require manual selection or generate a
   new Task identity for one of them.
3. Automatic fields:
   - `createdAt` takes the earliest;
   - `updatedAt / unreadAt` take the latest;
   - Title prefers the user's manually overridden version;
   - Terminal / model / searchable text take the latest valid Session projection.
4. Product fields cannot be directly OR-ed:
   - Pinned / archived / deleted conflicts must be decided by explicit membership rules;
   - Group and order conflicts must be decided by View Profile revision;
   - Before rules are confirmed, record the conflict and do not automatically resurrect deleted Tasks.

### Legacy Group Import

Each Hub / Node may already have a different local Group layout. Recommendations:

- Import each legacy layout with an independent `legacyViewOrigin`;
- Do not automatically merge same-named Groups;
- With only one source, adopt it directly;
- With multiple sources, retain them by default as independent groups "from <device>" and merge only after user confirmation;
- Task refs pass through workspace alias mapping first, then enter the account View Profile.

## Phased Rollout

### Phase 0: Contracts, Identity, and Observability

- Stable NodeId handshake.
- Workspace Registry / WorkspaceRef / alias schema.
- Change all Task keys, logs, and diagnostics to GlobalTaskRef.
- Define the Hub Protocol, Node Protocol, Bootstrap Protocol, and Resource Transfer Protocol.
- Introduce trusted connection roles and logical attachments at the protocol layer, without changing existing transports yet.
- First perform read-only inventory and migration dry-runs.

### Phase 1: Node Core and Hub Core

- Extract the sole Node Core composition root from `entry-http` / `entry-stdio`.
- Implement the local Node single-owner lock, daemon discovery, and embedded fallback.
- Change Desktop to an app-wide Hub Process, with multiple windows reusing it through independent MessagePort attachments.
- Add a logically independent Hub Core to Lite; Browser UI connects only to the Hub endpoint.
- Retain the existing per-window Host as a compatibility path, first performing dual-stack observation without immediate deletion.

### Phase 2: Unified Bootstrap, Tunnels, and Resource Transfer

- SSH / WSL / Docker handle only installing, starting, upgrading, discovering, and connecting the Node daemon.
- Direct URL, Browser Web, Desktop, and TUI use the same Node API.
- SSH uses direct-tcpip; WSL / Docker use `pixcode node connect` to the local socket.
- Introduce the unified `WorkspaceLeaseManager`, eliminating the three different Host / Agent reclamation semantics.
- Long text, images, and external files uniformly enter the Node Resource Store.
- The old stdio business server is retained for one compatibility cycle; the compat shim does transport only.

### Phase 3: Node API and Aggregation Catalog

- Node Task Summary keyset API.
- Split the running overlay from history pagination.
- Hub k-way merge, topology epoch, persistent offline catalog.
- Route to the source Node when opening a Task; conversation delivery semantics are unchanged.

### Phase 4: Model and Extension Scopes

- Split ProviderCatalog from Credential Binding.
- Account Model Profile revision sync.
- Node readiness.
- Fix the SSH / WSL Subagent UI / runtime split.
- Add a Node selector to Extension Settings.

### Phase 5: Federated Group

- Account View Profile.
- Legacy Group dry-run / import / conflict UI.
- Authoritative persistence of all sortOrders.
- Query group members by GlobalTaskRef.

### Phase 6: Legacy Data Migration and Legacy Path Retirement

- Two-database migration saga.
- File hash aliases.
- Split Desktop history / credential routes.
- Gradual dual-read/single-write, verification, rollback, and cleanup after the version period.
- Delete the `entry-stdio -> createLocalServices()` remote main path.
- Delete per-window SSH / Docker business Hosts; retain bootstrap / tunnel adapters.

## Case Planning

### Main Dimensions

| Dimension  | Representative values                                                            |
| ---------- | -------------------------------------------------------------------------------- |
| UI         | Browser Web / Desktop / Mobile remote                                            |
| Node       | local / direct server / SSH bootstrap / offline                                  |
| delivery   | desktop-continuous / browser-replayable / mobile-remote-replayable               |
| transport  | MessagePort / direct WSS / SSH tunnel / WSL connector / Docker connector / relay |
| config     | Profile current / Node stale / missing credential                                |
| task state | running / terminal / archived / deleted                                          |
| list       | timeline / workspace / pinned / grouped                                          |
| resource   | long-paste file / image / browser File / mobile attachment                       |
| migration  | clean / duplicate alias / same task same content / same task divergent           |

### First Candidate Cases

| ID     | Setup                                                                    | Action                                      | Assertion                                                                                                                    | Status           |
| ------ | ------------------------------------------------------------------------ | ------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------- | ---------------- |
| FED-01 | Web on A connects to Node A/B, Desktop on C connects to A/B/C            | Create Tasks on each Node                   | Both UIs display by GlobalTaskRef, without erroneous deduplication from identical taskId / path                              | accepted         |
| FED-02 | Three Nodes each have multiple pages of terminal Tasks and running Tasks | Scroll the timeline                         | The running overlay is pinned; history k-way merge has no duplicates or gaps; bodies are not pulled                          | proposed         |
| FED-03 | Node B is offline and the Hub has an old catalog cache                   | Open the unified list                       | B's Tasks show stale/offline; commands are blocked; A/C operate normally                                                     | proposed         |
| FED-04 | Account Profile revision N, Node B still on N-1                          | Create a Task on B                          | Sync to N first; when credentials are missing, block explicitly without silently switching models                            | proposed         |
| FED-05 | A/B Skills / Plugins / Subagents differ                                  | Open the candidate menu in B's Task         | Only B workspace + B node inventory is shown; the global matrix does not participate in execution                            | accepted         |
| FED-06 | An Account Group spans A/B Tasks                                         | Drag-sort in Web on A, refresh Desktop on C | Both ends converge on the same View Profile revision                                                                         | pending-decision |
| FED-07 | A legacy SSH alias and the new Node WorkspaceRef point to the same data  | Run migration and cold-start                | Task, Session, Group, and automation reconcile; the legacy alias produces no new rows                                        | proposed         |
| FED-08 | Two legacy aliases have the same taskId with different Session content   | Run migration                               | No overwrite; a conflict is generated and the original data and backups are retained                                         | proposed         |
| FED-09 | Mobile attaches to the C Desktop Hub                                     | Switch between A/B/C Tasks                  | Only existing attachments are used; no new Node runtime is created; replayable recovery boundaries are unchanged             | accepted         |
| FED-10 | Node B was started by Lite, and Desktop discovers B again via SSH        | Desktop connects to the same workspace      | The same NodeId / WorkspaceId is reused; no second Server, Task Index, or Agent owner is created                             | proposed         |
| FED-11 | Desktop and Browser simultaneously operate the same Task on Node A       | Both ends subscribe and send                | Logical connections are isolated; continuous / replayable recover separately; commands enter the same CLI inbox              | proposed         |
| FED-12 | Node B has a running task and the SSH tunnel disconnects                 | The Hub reconnects the tunnel               | The Node / Agent do not exit because the tunnel disconnected; recovery follows the new bootId / logEpoch or fails explicitly | proposed         |
| FED-13 | Docker exposes no ports                                                  | Desktop connects to the container           | The `docker exec` connector forwards only the local socket; business RPC shares the direct WSS schema                        | proposed         |
| FED-14 | Desktop converts long text to a file; Browser drags an image to Node B   | Send the prompt                             | The resource commits to B's Resource Store first; the prompt contains only B's ResourceRef; the Agent can read it            | proposed         |
| FED-15 | Mobile connects to Hub C and Node B is offline                           | Open B's historical Task                    | Only the stale summary is shown; Mobile does not trigger SSH / Docker bootstrap                                              | accepted         |
| FED-16 | The Lite Node and Desktop embedded Node compete for the same data dir    | Both ends start concurrently                | The single-owner lock guarantees one Node owner; the other end discovers and connects or fails explicitly                    | proposed         |
| FED-17 | An ordinary Browser forges a desktop clientMode                          | Establish a Node connection                 | The Node ignores the client-reported value and injects the replayable profile by authenticated role                          | accepted         |

### Pruning

- No full permutation of UI × Node × delivery × all Task states; Task Summary terminal states are proven by the Node API contract, and
  Desktop / Web each take one aggregation representative.
- Skill, Plugin, and Subagent each take one candidate-isolation representative; the shared invariant is Node capability authority.
- SSH / WSL / Docker do not each copy business aggregation cases; representatives are taken only at the bootstrap / identity migration layer.
- Conversation queue / fork / compact are not cross-multiplied with list pagination; they remain covered by the source Node's existing protocols.
- Mobile is not tested for creating an independent Hub / Node, because the product contract explicitly forbids it.

## Impact Surface

### must-inspect

- `packages/shared/src/remote-workspace-identity.ts`
- `packages/shared/src/remoteTarget.ts`
- `packages/shared/src/pixcode-protocol/index.ts`
- `packages/services/src/session/taskIndexRepo.ts`
- `packages/services/src/session/automationRepo.ts`
- `apps/pixcode-cli/packages/adapters/src/storage/session-store/`
- `packages/ui/src/hooks/useWorkspaceTaskLists.ts`
- `packages/ui/src/hooks/useGlobalTaskList.ts`
- `packages/ui/src/hooks/useGroupedTaskView.ts`
- `packages/ui/src/lib/buildGroupedTaskViewFromSessions.ts`
- `packages/ui/src/lib/taskListMembershipSets.ts`
- `packages/desktop/src/host/remoteWorkspaceServiceCollection.ts`
- `packages/desktop/src/main/desktopRemoteSessions.ts`
- `packages/desktop/src/main/desktopHostProcess.ts`
- `packages/desktop/src/main/webRemoteControlSharedHostAttachments.ts`
- `packages/desktop/src/host/serverRemoteConnection.ts`
- `packages/server/src/entry-http.ts`
- `packages/server/src/entry-stdio.ts`
- `packages/server/src/http.ts`
- `packages/server/src/remote/connect.ts`
- `packages/server/src/remote/create-backend.ts`
- `packages/server/src/remote/ssh-backend.ts`
- `packages/server/src/remote/wsl-backend.ts`
- `packages/server/src/remote/docker-backend.ts`
- `packages/services/src/node.ts`
- `packages/services/src/pixcode-agent/pixcodeAgentProcessManager.ts`
- `scripts/build-pixcode-lite.mjs`

### should-inspect

- Model Provider storage / registry / remote sync
- Skill / Plugin / Subagent discovery and sync
- `lastWorkspaceSession` and Connection Profile persistence
- Web remote workspace list snapshot
- Hub persistent cache, search, pin / archive membership
- Node daemon supervisor, single-owner lock, and bootId
- Hub / Node connection capability, logical attachment multiplex
- Resource Store quotas, resumable transfer, janitor, and cross-Node misuse prevention

### invariant-only

- V4 Session runtime / conversation projection
- owner / lease / queued command
- Desktop continuous and Mobile replayable
- The relay / desktop main pure pass-through boundary
- V4 CommandInbox, command ACK/query, owner/lease, and connection-scoped subscriptions

## Proposed Feature Graph Delta

Update the feature graph after the product semantics are confirmed; suggested additions:

- `capability.federated-node-hub`
- `capability.unified-node-runtime`
- `state.account-model-profile`
- `state.node-capability-manifest`
- `state.federated-task-view-profile`
- `service.hub-core`
- `service.node-core`
- `service.node-bootstrap`
- `service.node-resource-store`
- `service.logical-attachment-multiplexer`
- `service.node-workspace-registry`
- `service.federated-task-query`
- `persistence.workspace-alias-ledger`
- `persistence.hub-task-summary-catalog`
- `boundary.browser-replayable`
- `boundary.mobile-remote-replayable`
- `invariant.global-task-ref`

## Awaiting User Decisions

1. Do custom API Keys sync E2E across devices, or is only model metadata synced with Secrets staying Node-local?
2. Must custom Groups / manual order be completely identical between Web on A and Desktop on C?
3. When a Node is offline, should the last Task summaries continue to display after a UI restart, or only "Node offline"?
4. For the same legacy Task's pin / archive / deleted conflicts, is the conservative priority `deleted > archived > pinned > normal`
   adopted?
5. When a cloned Node data directory duplicates a NodeId, is the newly discovered machine treated as a clone by default and forced to generate a new NodeId?
6. Does the Node daemon run long-term independently of the UI by default:
   - Recommended: Lite / manually installed Nodes run long-term; the Desktop embedded fallback follows the App lifecycle;
   - Alternative: all bootstrap Nodes exit by idle policy after no tasks / leases remain.
7. May the Lite Hub register a Mobile relay device role like the Desktop Hub:
   - Recommended: allowed, but only with explicit user enablement; Mobile still cannot directly bootstrap new Nodes.
8. Does Browser Web fixedly use replayable delivery:
   - Recommended: yes; Browser tabs refresh, sleep, and disconnect, and should not masquerade as Desktop continuous.
9. May the Hub automatically restore offline Nodes under pre-authorized Connection Profiles:
   - Recommended: Desktop / Lite Hubs may restore by device policy; a Mobile attachment itself has no authority to create or modify that policy.
