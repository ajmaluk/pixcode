# PixCode Communication Protocol Layers (Current Facts)

> This document gives the simplest model for understanding current process communication. It is a three-layer mental model of the project architecture, not a requirement that every link strictly pass through the same protocol stack.

## First, Remember the Three Layers

```text
Layer 3: Content — what to do
Layer 2: Envelope — how to describe, number, and match messages
Layer 1: Channel — through what pipe messages are transported
```

An analogy with sending a parcel:

```text
The items in the parcel = business content
The shipping label and packaging = message protocol
Trucks, roads, planes = transport channels
```

When sending, package downward from Layer 3; when receiving, unpack upward from Layer 1.

## Layer 1: Channel (Transport)

The channel only carries bytes or structured messages and does not understand business such as chat, files, or Git.

Current project channels include:

- `MessagePort`: the local port between Renderer and Window Host.
- `stdio`: standard input/output between Host and `pixcode-cli`, and between `pixcode-server` and its Agent child process.
- `WebSocket`: connecting to an existing `pixcode-server`, or to the phone remote-control Relay.
- Electron IPC: platform calls between Renderer and Main.
- UtilityProcess `postMessage`: process control messages between Main and Window Host.

This layer answers: **"Which pipe does the message travel through?"**

## Layer 2: Envelope (Message / Call Protocol)

This layer packages content into processable messages, solving:

- Is this a request, a response, or an event?
- What is the request number?
- Which service and which method are called?
- Which request should the response match?
- How is data serialized?

There are currently three main forms:

### `@pixcode/rpc`

A generic Service call protocol supporting `call`, `response`, `listen`, and event notifications. It is mainly used for:

- Renderer ↔ Window Host;
- Window Host ↔ remote `pixcode-server`.

### PixCode Protocol JSON envelope

The JSON request/response/notification shell used by Host and `pixcode-cli`, with a typical structure as follows (some identity fields omitted for readability):

```json
{
  "id": 42,
  "method": "v4/command",
  "params": {
    "commandId": "cmd-123",
    "clientId": "desktop-client",
    "sessionId": "session-1",
    "type": "sendText",
    "payload": { "text": "hello" }
  }
}
```

These JSON objects are usually transported over stdio as NDJSON (one JSON per line).

### Typed IPC / `postMessage`

Main's control messages do not go through generic `@pixcode/rpc`; instead they directly send structured objects with a `type`, for example:

```ts
{
  type: "attach-service-port",
  attachmentId: "...",
  clientMode: "desktop-continuous",
}
```

Here the `type` itself is the message routing information.

## Layer 3: Content (Business Meaning)

This layer defines the business meaning a message truly expresses.

### V4 Conversation Protocol

V4 handles Agent sessions and conversation facts, for example:

- Commands: `createSession`, `sendText`, `stop`, `compact`, `switchModelConfig`;
- Command ACKs: accepted, rejected, expired, duplicate, etc.;
- Conversation topics: snapshot, delta, `seq`, `revision`;
- Subscription, disconnect recovery, resync;
- `desktop-continuous` and `web-remote-replayable` delivery semantics.

V4's final fact source and command arbiter is the workspace's `pixcode-cli`, not the Renderer, Main, or Relay.

### Service API

The Service API is the capability the Host exposes externally, for example:

- `fileService.readFile`;
- `terminalService.create`;
- `gitService.status`;
- `pixcodeAgentService.sendConversationCommandV4`;
- `pixcodeAgentService.subscribeConversationV4`.

The Service API can carry V4, and can also carry non-V4 capabilities such as files, terminals, and Git.

### Host Control Messages

What passes between Main and Host is process and connection control, for example:

- Initializing the Host;
- `ConnectRemoteWorkspace`;
- `AttachServicePort` / `DetachServicePort`;
- Rebinding attachments after Renderer reload.

These are not V4 conversation commands.

## Link Correspondence

| Link                          | Layer 3: Content                               | Layer 2: Envelope            | Layer 1: Channel       |
| ----------------------------- | ---------------------------------------------- | ---------------------------- | ---------------------- |
| Renderer → Host               | Service API, V4 commands/queries/subscriptions | `@pixcode/rpc`               | `MessagePort`          |
| Renderer → Main               | Platform operations                            | Electron IPC channel         | Electron IPC           |
| Main → Host                   | Host control messages                          | typed `{ type, ... }`        | `postMessage`          |
| Host → local CLI              | V4, a few legacy operations                    | PixCode Protocol JSON        | stdio NDJSON           |
| Host → `pixcode-server`       | Remote Service API, parameters may carry V4    | `@pixcode/rpc`               | SSH stdio or WebSocket |
| `pixcode-server` → remote CLI | V4, a few legacy operations                    | PixCode Protocol JSON        | stdio NDJSON           |
| Phone → Relay → Main          | Remote-control Service/V4 calls                | relay envelope + `rpc-frame` | WebSocket              |

Phone remote control also enters the existing Window Host through a shared-host attachment; Relay and Main are responsible only for authentication, pairing, heartbeat, frame pass-through, and attachment scheduling, and hold no conversation/task/stream business state.

## Complete Path of a Remote `sendText`

```text
Layer 3: V4 sendText command
        │
        ▼
Renderer
  Layer 2: @pixcode/rpc call sendConversationCommandV4(...)
  Layer 1: MessagePort
        │
        ▼
Window Host
  Layer 2: remote @pixcode/rpc Service call
  Layer 1: SSH stdio / WebSocket
        │
        ▼
pixcode-server
  Layer 2: PixCode Protocol JSON, method = "v4/command"
  Layer 1: child-process stdio
        │
        ▼
Remote pixcode-cli
  CommandInbox arbitrates and executes sendText
```

The same V4 command can be carried by multiple "calls", but "command" and "call" are not the same concept:

```text
V4 command = a concrete business intent, e.g. sendText
V4 call = calling the Service API to deliver that command to the next hop
```

Therefore, the screenshot's "Host → pixcode-server: V4 call" is more accurately stated as:

> **Remote Service RPC, carrying a V4 command or V4 query in its parameters.**

## Related Implementation Entry Points

- [Code Architecture Overview](./pixcode-code-architecture-overview.md)
- [Message Flow](./message-flow.md)
- [`@pixcode/rpc` layered implementation](../../packages/rpc/src/index.ts)
- [V4 command schema](../../packages/shared/src/pixcode-protocol-v4/command.ts)
- [V4 transport schema](../../packages/shared/src/pixcode-protocol-v4/transport.ts)
- [Remote RPC connection](../../packages/server/src/remote/connect.ts)
- [pixcode-server stdio RPC server](../../packages/server/src/stdio.ts)
- [Agent PixCode Protocol client](../../packages/services/src/pixcode-agent/pixcodeProtocolClient.ts)
