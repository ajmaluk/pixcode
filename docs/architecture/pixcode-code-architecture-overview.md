# PixCode Code Architecture Overview (Current Facts)

> This document is the current entry point for process and layering architecture. Historical plans and migration plans cannot override the definitions here.

## One-Sentence Model

PixCode can run multiple workspace windows; each window has exactly one Window Host, and each workspaceKey has at most one chat CLI. The Renderer accesses capabilities only through service/protocol boundaries; the CLI holds the authoritative conversation state. Remote workspace connections and scoped services are also managed by the same Host of that window.

```text
Electron App
├─ Main Process (scheduling/native capabilities/attachment relay)
└─ Workspace Window (an independent set per window)
   ├─ Renderer
   └─ Window Host (unique PID)
      ├─ LocalSource
      │  ├─ workspaceKey A ── stdio ── pixcode-cli A
      │  └─ workspaceKey B ── stdio ── pixcode-cli B
      ├─ RemoteConnectionRegistry
      │  ├─ SSH / WSL pooled connection
      │  ├─ Docker / Server dedicated connection
      │  └─ remoteSessionId -> workspaceKey scoped services
      ├─ ControllerProjection (workspace/task list facts)
      └─ AttachmentRegistry
         ├─ desktop-continuous
         └─ web-remote-replayable
```

Window, Host, connection, and workspace are not the same layer: the window Host isolates local CLIs by workspaceKey and maintains remote connections and logical sessions in-process. SSH shares one connection and one remote `pixcode-server` within the same window under the same normalized target; WSL shares connections by normalized distro/user and keeps the existing 60-second idle TTL/running-task protection; Docker and Server keep dedicated connections. All transports still retain independent `remoteSessionId`, attachment, and workspaceKey; connection reuse does not mean workspace identity merging.

## Process Responsibilities

### Main Process

Does only platform scheduling: window lifecycle, native dialogs, external URLs, OAuth callbacks, supervision of the unique window Host Process, remote connection control requests and thin MessagePort/broadcast/remote-control attachment forwarding, and log receiving. Main does not own connection pools, logical session lifecycle, task projection, rows, streams, queues, snapshots, goals, or interaction state; `remoteSessionId` is assigned by the Window Host.

### Renderer

Responsible for React UI, routing, layout, and local state such as drafts/scroll/focus; it sends intent through hooks/service proxies and the V4 transport; it subscribes to snapshot/delta to render projections. The Renderer does not directly call Repo/Node/CLI and does not maintain a second authoritative conversation.

### Host Process

Initializes window-local services through `createLocalServices({ parentPort })` and maintains `RemoteConnectionRegistry`, `ControllerProjection`, and `AttachmentRegistry` in the same process. The Host selects or starts a local CLI by workspaceKey, or routes scoped facades to remote authoritative services; list membership, online/running/waiting facts, and list write routing are held by the Controller, but the Host does not assemble conversation rows, streams, permissions, or runtime snapshots on behalf of the CLI reducer.

One window registers only one realtime `hostId`. Each attachment independently holds a trusted `clientMode`, subscription, seq, backpressure, and dispose; closing one attachment does not destroy a connection that still has other owners. Remote disconnect retains the last trusted task projection and marks it offline; all IO/mutation fails closed and must not fall back to local; after reconnect, a new source snapshot atomically replaces it.

Real window close, app quit, and update install wait only for that window's unique Host; inside the Host, attachments, the remote registry, and local services are released with bounds. Phone attachment disconnect releases only the attachment and does not enter the Host shutdown barrier.

### pixcode-cli

Each workspaceKey has at most one chat CLI process. The CLI hosts session/core runtime, the V4 command inbox, idempotency/CAS decisions, the ProductProjection reducer, conversation topics, queues, goals, interactions, tools, and model runtime state.

## Workspace Identity

```text
workspaceKey = workspaceIdentity?.trim() || workspacePath
```

- Identity/isolation uses workspaceKey: CLI mapping, session binding, caches, queues, persistence, and cross-process correlation.
- File execution uses workspacePath: cwd, file reads/writes, Git, and path display.
- SSH/WSL/Docker must pass `workspaceIdentity`; remote control also carries `remoteSessionId` throughout.

Do not derive the same workspace identity from the same remote path, and do not hand-write remote identity formats in business code.

## Monorepo Layering

| Module              | Responsibility                                                             |
| ------------------- | -------------------------------------------------------------------------- |
| `packages/shared`   | Cross-process types, V4 schema, workspace identity, and platform contracts |
| `packages/rpc`      | Channel RPC, MessagePort/WebSocket transport, logging middleware           |
| `packages/services` | Host business service interfaces and Node implementations                  |
| `packages/client`   | Service proxy and client transport assembly                                |
| `packages/ui`       | Platform-independent React UI, hooks, V4 projection store                  |
| `packages/desktop`  | Electron main/preload/renderer/host shell                                  |
| `apps/pixcode-cli`  | Agent core, command, projection, and app-server                            |

```text
UI -> hooks/types -> service/protocol contracts
Host services -> adapters/interfaces -> runtime implementations
Desktop/Web shells -> dependency injection -> shared UI
```

The UI must not directly call Repo, Services must not reference concrete Runtime implementations, non-Types modules must not be imported across domains, and circular dependencies must not form.

## Conversation Data Flow

```text
UI command
  -> Host transport
  -> workspace CLI command inbox
  -> core events
  -> ProductProjection
  -> snapshot/delta
  -> SessionDataLayer
  -> ConversationProjectionStore
  -> UI rows/status/composer
```

Desktop and mobile share this fact chain. The difference is only the delivery profile: desktop is continuous; the phone is replayable and recovers by snapshot on gaps. The relay/Main must not sink business state.

## Platform Abstraction and UI Rules

- The UI accesses platform capabilities such as directory selection and external links through `IPlatformService`.
- Components obtain dependencies through hooks such as `useServices()` and `usePlatform()`, and do not directly use `window.pixcode` or service singletons.
- Desktop/Web/Mobile differences are handled through assembly and dependency injection, not hard-coded platform branches in shared components.

## Current Fact Entry Points

- [Communication Protocol Layers](./communication-protocol-layers.md)
- [PixCode Protocol](../pixcode-protocol.md)
- [Message Flow](./message-flow.md)
- [Web Remote Control Architecture](../web-remote-control/web-remote-control-architecture.md)
- [Task Realtime Sync](../web-remote-control/task-realtime-sync.md)
- [Chat Message Queue](../ui/chat-message-queue.md)
