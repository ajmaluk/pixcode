# PixCode early layered architecture (historical)

This document records the layering background from when the project started with a shared UI + Channel RPC + service interfaces. It no longer describes the current Host count, remote topology, Root props, or conversation data flow; for the current facts, read the [PixCode code architecture overview](./pixcode-code-architecture-overview.md).

## Design principles that remain valid

- Desktop, Web, and mobile remote reuse `packages/ui`; platform differences are handled through dependency injection.
- The UI depends on service/protocol interfaces and does not call the Repo, Node implementations, or Electron main directly.
- `packages/rpc` provides only channel, transport, proxy, event, and logging middleware; it owns no business semantics.
- `packages/services` defines the Host business interfaces and Node implementations; `packages/client` creates the service proxies.
- `packages/desktop` / `packages/web` handle platform assembly and must not leak platform objects back into the shared UI.
- A new service should still register its descriptor, implementation, accessor, and client proxy, and keep type imports browser-safe.

## Early assumptions that no longer hold

Early documentation described the system as a "single server + HTTP/WebSocket/stdio three entry points" and had the renderer assemble chat state itself from task/session events. Those assumptions have been replaced by the following implementations:

```text
Old: Renderer reducer -> task state -> UI
New: PixCode CLI ProductProjection -> V4 topic -> read-only UI store

Old: one abstract server carries every deployment form
New: a per-window Host/service graph + workspace-scoped CLI + remote attachment
```

The following content has likewise expired:

- `Root` assembling platform capabilities directly through `credentialStore` / `onConnectRemote` props;
- the UI using `window.pixcode` or a service concrete singleton;
- credentials being exposed directly to the renderer through the platform bridge;
- the task list, conversation rows, queue, and stop/fork availability being uniformly owned by the renderer store;
- a remote workspace being identifiable by `workspacePath` alone.

## Current dependency direction

```text
packages/shared  <- schema / platform contracts
packages/rpc     <- transport / channel mechanics
packages/services<- Host service interfaces + Node implementations
packages/client  <- typed service proxies
packages/ui      <- hooks + V4 projection consumers
desktop/web      <- platform composition
apps/pixcode-cli   <- Agent runtime + V4 authority
```

Cross-domain code may depend only on the other side's public Types/contract. New conversation protocol work changes `packages/shared/src/pixcode-protocol-v4/` first, then synchronizes the CLI, Host transport, and multi-client consumers.

## Current entry points

- [Code architecture overview](./pixcode-code-architecture-overview.md)
- [Message Flow](./message-flow.md)
- [RPC architecture](./rpc.md)
- [PixCode Protocol](../pixcode-protocol.md)
