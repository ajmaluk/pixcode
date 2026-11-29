# @pixcode/rpc

A VS Code-style IPC communication abstraction framework. Transport-independent, type-safe, supporting bidirectional RPC and remote connections.

## Architecture Overview

The framework has 7 layers, built from bottom to top:

```
┌──────────────────────────────────────────────────────────────┐
│  Layer 6: Remote                                             │
│  RemoteAuthorityResolver → SocketFactory → PersistentProtocol│
│  → IPCClient → channel.call()                                │
├──────────────────────────────────────────────────────────────┤
│  Layer 5: ProxyChannel                                       │
│  fromService(service) ↔ toService(channel)                   │
├──────────────────────────────────────────────────────────────┤
│  Layer 4: IPCServer (1:N) / IPCClient (1:1 bidirectional)    │
│  Connection management, routing, multicast                   │
├──────────────────────────────────────────────────────────────┤
│  Layer 3: ChannelServer / ChannelClient                      │
│  Channel-based RPC (call / listen)                           │
├──────────────────────────────────────────────────────────────┤
│  Layer 2: IMessagePassingProtocol                            │
│  send(buffer) / onMessage: Event<buffer>                     │
├──────────────────────────────────────────────────────────────┤
│  Layer 1: Serialization (VQL + type tags)                    │
│  serialize() / deserialize()                                 │
├──────────────────────────────────────────────────────────────┤
│  Layer 0: Foundation                                         │
│  Event / Emitter / Disposable / VSBuffer / CancellationToken │
└──────────────────────────────────────────────────────────────┘
```

**Key insight**: each layer depends only on the layer below. Layer 3 and above do not care about the underlying transport at all — Electron IPC, MessagePort, WebSocket, and TCP can all use the same RPC code.

## File Structure

```
packages/rpc/src/
├── index.ts            # Unified exports
├── foundation.ts       # Layer 0: Event, Emitter, Disposable
├── buffer.ts           # VSBuffer cross-platform binary abstraction
├── serialization.ts    # Layer 1: Binary serialization
├── protocol.ts         # Layer 2: Message passing protocol
├── channels.ts         # Layer 3: Channel RPC
├── ipc.ts              # Layer 4: Multi-connection management
├── proxy-channel.ts    # Layer 5: Automatic service proxying
└── remote.ts           # Layer 6: Remote connection infrastructure
```

---

## Layer 0: Foundation

### Disposable — Resource lifecycle

```typescript
import { IDisposable, toDisposable, DisposableStore } from "@pixcode/rpc";

// Wrap a cleanup function
const d = toDisposable(() => socket.close());

// Batch management
const store = new DisposableStore();
store.add(subscription1);
store.add(subscription2);
store.dispose(); // Clean up everything at once
```

### Event / Emitter — Event system

`Event<T>` is a function signature: `(listener: (e: T) => void) => IDisposable`. Subscribing returns a disposable used to unsubscribe.

```typescript
import { Emitter, Event } from "@pixcode/rpc";

class FileWatcher {
  private _onDidChange = new Emitter<string>();
  readonly onDidChange: Event<string> = this._onDidChange.event;

  detectChange(path: string) {
    this._onDidChange.fire(path);
  }
}

// Usage
const watcher = new FileWatcher();
const sub = watcher.onDidChange((path) => console.log("changed:", path));
sub.dispose(); // Unsubscribe
```

Emitter supports lazy-initialization hooks, which are the core of the whole framework's network efficiency:

```typescript
const emitter = new Emitter<Data>({
  onWillAddFirstListener: () => {
    /* The first subscriber arrived; start pulling data */
  },
  onDidRemoveLastListener: () => {
    /* The last subscriber left; stop pulling */
  },
});
```

**Event utility methods**:

| Method                    | Purpose                            |
| ------------------------- | ---------------------------------- |
| `Event.once(event)`       | Fires only once, auto-unsubscribes |
| `Event.toPromise(event)`  | Converts an event to a Promise     |
| `Event.filter(event, fn)` | Filters events                     |
| `Event.map(event, fn)`    | Transforms event values            |

### CancellationToken — Async cancellation

```typescript
import { CancellationTokenSource } from "@pixcode/rpc";

const cts = new CancellationTokenSource();
doWork(cts.token);
cts.cancel(); // Notify cancellation
cts.dispose(); // Release resources
```

---

## Layer 1: Serialization

Binary serialization, in the format `[1-byte type tag] [VQL-encoded length] [data]`.

Supported types: Undefined, String (UTF-8), Buffer, VSBuffer, Array (recursive), Object (JSON fallback), Int (VQL-encoded).

Binary fields embedded in Objects (`Uint8Array`, including Node `Buffer`) are encoded as base64 with a marker, at about 4/3 the size of the raw bytes, and restored to `Uint8Array` on the receiving side. The judgment is based on the field's original value, not the value `JSON.stringify` passes to the replacer: `Buffer` has `toJSON()` and would first be expanded into `{type:"Buffer",data:[...]}`. Transmitted as a number array, the size is about 3.6x, decoding a 15MB archive takes over ten seconds, and beyond about 28MB it exceeds the remote WebSocket single-message 100MiB limit.

VQL (Variable-Length Quantity) encoding: small integers need only 1 byte (vs 4 bytes in JSON), saving substantial space.

```typescript
import { BufferWriter, BufferReader, serialize, deserialize } from "@pixcode/rpc";

const writer = new BufferWriter();
serialize(writer, { name: "test", count: 42, data: [1, 2, 3] });
const buffer = writer.buffer;

const reader = new BufferReader(buffer);
const value = deserialize(reader); // { name: 'test', count: 42, data: [1, 2, 3] }
```

---

## Layer 2: Protocol

### IMessagePassingProtocol — Transport abstraction

This is the framework's key abstraction boundary. Any transport implementing this interface can plug into all upper-layer capabilities:

```typescript
interface IMessagePassingProtocol {
  send(buffer: VSBuffer): void;
  readonly onMessage: Event<VSBuffer>;
  drain?(): Promise<void>;
}
```

### Built-in protocol implementations

| Implementation        | Scenario                             | Characteristics                                                            |
| --------------------- | ------------------------------------ | -------------------------------------------------------------------------- |
| `SocketProtocol`      | TCP / raw Socket                     | 13-byte message frame header; handles TCP packet coalescing/splitting      |
| `PersistentProtocol`  | Scenarios needing reliable transport | ACK confirmation + unconfirmed message replay + heartbeat (5s) + reconnect |
| `MessagePortProtocol` | Web Worker / Electron IPC            | No framing needed (MessagePort naturally preserves message boundaries)     |
| `createQueuePair()`   | Testing / in-process communication   | Returns two in-memory interconnected protocols                             |

### createQueuePair — Testing tool

```typescript
import { createQueuePair } from "@pixcode/rpc";

const [clientProtocol, serverProtocol] = createQueuePair();
// Data sent by clientProtocol.send() appears in serverProtocol.onMessage, and vice versa
```

---

## Layer 3: Channel RPC

### Core concepts

**IChannel** (client perspective):

```typescript
interface IChannel {
  call<T>(command: string, arg?: any, cancellationToken?: CancellationToken): Promise<T>;
  listen<T>(event: string, arg?: any): Event<T>;
}
```

**IServerChannel** (server perspective):

```typescript
interface IServerChannel<TContext = string> {
  call<T>(
    ctx: TContext,
    command: string,
    arg?: any,
    cancellationToken?: CancellationToken,
  ): Promise<T>;
  listen<T>(ctx: TContext, event: string, arg?: any): Event<T>;
}
```

The only difference is the `ctx` parameter — identifying which client the request comes from.

### ChannelServer + ChannelClient

```typescript
import { ChannelServer, ChannelClient, createQueuePair } from "@pixcode/rpc";

const [cp, sp] = createQueuePair();

// Server
const server = new ChannelServer(sp, "server-ctx");
server.registerChannel("calc", myCalculatorChannel);

// Client
const client = new ChannelClient(cp);
const calc = client.getChannel("calc");
const result = await calc.call<number>("add", [1, 2]); // Call a method
calc.listen<string>("onDidLog")((msg) => console.log(msg)); // Subscribe to an event
```

### Message protocol

```
Client → Server:
  Promise(100)       Call a method
  PromiseCancel(101) Cancel a call
  EventListen(102)   Subscribe to an event
  EventDispose(103)  Unsubscribe

Server → Client:
  Initialize(200)      Handshake complete
  PromiseSuccess(201)  Call succeeded
  PromiseError(202)    Call failed (Error)
  PromiseErrorObj(203) Call failed (non-Error)
  EventFire(204)       Event fired
  EventError(205)      Subscription setup failed; terminates that subscription
```

Event subscription failure belongs to the request boundary. `ChannelServer` catches synchronous errors when obtaining the event and binding listeners, returns an independent `EventError`, establishes no active subscription, and does not let a service request-rejection error exit the Host.
On receiving it, `ChannelClient` releases the corresponding event listeners and records the channel, event name, and reason; the error must not be delivered to listeners as a business event. Callers re-requesting must create a new subscription; the failure does not affect other calls on the same channel.
Old clients ignore the unknown `205` response; the server still establishes no failed subscription, so it does not disguise the error as a normal event.

---

## Layer 4: IPCServer / IPCClient

### IPCServer — One-to-many

One server manages multiple client connections. Supports reverse RPC (server calling clients).

```typescript
import { IPCServer, IPCClient, StaticRouter, createQueuePair } from "@pixcode/rpc";

// Server listens for connection events
const server = new IPCServer(onDidClientConnect);

// Register a global service (accessible to all clients)
server.registerChannel("config", configChannel);

// Reverse RPC: server calls a specific client
const windowChannel = server.getChannel(
  "windowInfo",
  new StaticRouter((ctx) => ctx === "window-1"),
);
const title = await windowChannel.call<string>("getTitle");

// Multicast: aggregate events from all clients
const allEvents = server.getChannel("notifications", () => true).listen("onNotification");
```

### IPCClient — One-to-one bidirectional

Both client and server, suited to peer communication:

```typescript
const ipcClient = new IPCClient(protocol, "my-client-id");

// As a client, call remote
const remote = ipcClient.getChannel("service");

// As a server, register local services
ipcClient.registerChannel("localService", myChannel);
```

---

## Layer 5: ProxyChannel ⭐

**This is the framework's killer feature** — zero-boilerplate service exposure and consumption.

### Problem

Without ProxyChannel, every service needs hand-written switch-case mapping:

```typescript
// 😩 Every service has to write this
class FileServiceChannel implements IServerChannel {
  call(ctx, command, arg) {
    switch (command) {
      case "readFile":
        return this.service.readFile(arg[0]);
      case "writeFile":
        return this.service.writeFile(arg[0], arg[1]);
      // ... every method needs manual mapping
    }
  }
}
```

### Solution

```typescript
import { ProxyChannel } from "@pixcode/rpc";

// ✅ Server: expose in one line
const channel = ProxyChannel.fromService(fileService);
server.registerChannel("fs", channel);

// ✅ Client: consume in one line
const fs = ProxyChannel.toService<IFileService>(client.getChannel("fs"));
await fs.readFile("/path"); // Like calling a local method
fs.onDidChangeFile((e) => console.log(e)); // Event subscription is transparent too
```

### Naming conventions

ProxyChannel automatically distinguishes methods and events by naming convention:

| Naming pattern           | Type                                 | Example                       |
| ------------------------ | ------------------------------------ | ----------------------------- |
| `onXxx` (on + uppercase) | Static event                         | `onDidChange`, `onError`      |
| `onDynamicXxx`           | Dynamic event (method returns Event) | `onDynamicDidChangeFile(uri)` |
| Other                    | RPC method                           | `readFile`, `writeFile`       |

### Event buffering

`fromService` automatically buffers events — events fired before the first subscriber appears are not lost, and the buffer flushes first on subscription.

---

## Layer 6: Remote

Complete remote connection infrastructure, supporting SSH, WSL, Docker, and similar scenarios.

### Core components

**RemoteAuthorityResolverService** — resolves remote authorities:

```typescript
// Authority format: "type+identifier", e.g. "ssh+myserver", "wsl+Ubuntu"
const resolver = new RemoteAuthorityResolverService();
resolver.register("ssh", sshResolver);

const result = await resolver.resolve("ssh+myserver");
// → { authority, connectTo: WebSocketRemoteConnection | ManagedRemoteConnection }
```

**RemoteSocketFactoryService** — creates connections:

```typescript
const factory = new RemoteSocketFactoryService();
factory.register(RemoteConnectionType.WebSocket, webSocketFactory);

const socket = await factory.connect(connectTo, path, query);
```

**createURITransformer** — URI scheme conversion:

```
Client → Server:
  vscode-remote://ssh+myserver/home/user/file.txt → file:///home/user/file.txt

Server → Client:
  file:///home/user/file.txt → vscode-remote://ssh+myserver/home/user/file.txt
```

### RemoteAgentConnection

Complete lifecycle management: resolve authority → create socket → wrap PersistentProtocol → return IPCClient. Supports automatic reconnect on disconnect (exponential backoff: 0, 5, 5, 10, 10, 10, 10, 10, 30 seconds).

```typescript
const connection = new RemoteAgentConnection("ssh+myserver", resolver, socketFactory);
const ipcClient = await connection.connect();

// Use remote services transparently
const remoteFS = ProxyChannel.toService<IFileService>(ipcClient.getChannel("filesystem"));
await remoteFS.readFile("/remote/path");

// Listen to connection state
connection.onDidStateChange((state) => {
  // 'connected' | 'reconnecting' | 'disconnected'
});
```

---

## Typical Usage Patterns

### Simplest pattern: direct RPC

```typescript
const [cp, sp] = createQueuePair();
const server = new ChannelServer(sp, "ctx");
const client = new ChannelClient(cp);

server.registerChannel("myService", ProxyChannel.fromService(myService));

const remote = ProxyChannel.toService<IMyService>(client.getChannel("myService"));
await remote.doSomething();
```

### Electron main process ↔ renderer process

```typescript
// Main process
const protocol = new MessagePortProtocol(electronPort);
const server = new ChannelServer(protocol, "main");
server.registerChannel("app", ProxyChannel.fromService(appService));

// Renderer process
const protocol = new MessagePortProtocol(electronPort);
const client = new ChannelClient(protocol);
const app = ProxyChannel.toService<IAppService>(client.getChannel("app"));
```

### Multi-window management

> Generic RPC capability note: each PixCode workspace window owns a unique Window Host. Both base and remote-scoped MessagePorts connect to that Host; SSH/WSL pools and Docker/Server dedicated connections are Host-internal resources and no longer correspond to extra Host processes. Channels/contexts must maintain window, remoteSessionId, attachment, and workspaceKey isolation.

```typescript
const server = new IPCServer(onDidWindowConnect);
server.registerChannel("config", ProxyChannel.fromService(configService));

// Send a command to a specific window
const targetWindow = server.getChannel("window", (ctx) => ctx === "window-2");
await targetWindow.call("focus");

// Aggregate events from all windows
const allCloses = server.getChannel("window", () => true).listen("onDidClose");
```

---

## Design Principles

1. **Transport independence** — `IMessagePassingProtocol` is the sole abstraction boundary; new transports only implement this interface
2. **Lazy subscription** — events produce network traffic only when subscribers exist (driven by Emitter hooks)
3. **Disposable everything** — every component implements `IDisposable`, eliminating resource leaks
4. **Error pass-through** — exceptions are automatically serialized and rebuilt, preserving stack traces
5. **Zero-boilerplate proxying** — ProxyChannel uses naming conventions + ES6 Proxy to eliminate hand-written mapping
6. **Reliable transport** — PersistentProtocol provides ACK + message replay + heartbeat + reconnect

## Run Examples

```bash
pnpm --filter @pixcode/rpc demo:basic    # Basic RPC
pnpm --filter @pixcode/rpc demo:proxy    # ProxyChannel
pnpm --filter @pixcode/rpc demo:remote   # Remote connection
```
