# RPC Channel initialization timing and the "Unknown channel" problem

## Symptoms

In Remote mode, opening a window reports an error:

```
[DirectoryBrowser] Failed to get system info: Unknown channel: Channel name 'system'
timed out after 1000ms
```

## ChannelClient state transitions

```
Uninitialized ──[receives Initialize(200)]──→ Idle ──[sends request]──→ Idle (unchanged)
```

- **Uninitialized**: the server Initialize has not been received yet; all requests queue automatically (`whenInitialized()`) and do not time out
- **Idle**: Initialize has been received; requests are sent immediately

## Full communication flow

### Local mode (normal)

```
Main Process                    Host Utility Process              Renderer
───────────                     ─────────────────                 ────────
fork host process ──────────→
                                parentPort.on("message")
                                  new ChannelServer()
                                  ├── sends Initialize immediately ──────────→ receives Initialize
                                  ├── state → Idle                   ChannelClient: Uninitialized → Idle
                                  │
                                  createLocalServices()  (synchronous)
                                  exposeOnChannelServer()  (synchronous)
                                  registers file/system/terminal/...
                                                                     DirectoryBrowser mounts
                                                                     useEffect → systemService.info()
                                                                     RPC request sent ← ─ ─ ─ ─ ─ ─ ─ ─ ─
                                                                  ← ─ system channel registered, handled directly
                                                                     returns result ──────────────────────→
```

**No problem**: after `Initialize` is sent, `registerChannel` executes synchronously right away. When the Renderer receives `Initialize` and sends a request, the channel is already registered.

### Remote mode (with the bug)

```
Main Process                    Host Utility Process              Renderer
───────────                     ─────────────────                 ────────
fork host process ──────────→
                                parentPort.on("message")
                                  new ChannelServer()
                                  ├── sends Initialize immediately ──────────→ receives Initialize
                                  │                                 ChannelClient: Uninitialized → Idle
                                  │
                                  await setupRemoteConnection()     DirectoryBrowser mounts
                                    (SSH connection, maybe 2-5s)        useEffect → systemService.info()
                                  │                                 RPC request sent ─ ─ ─ ─ ─ ─ ─ ─ ─ →
                                  │                                 system channel does not exist!
                                  │                                 enters the pendingRequests queue
                                  │                                 sets a 1000ms timeout timer
                                  │
                                  │                                 ─── after 1000ms ───
                                  │                                 timeout! error:
                                  │                                 "Unknown channel: 'system'"
                                  │
                                  ... SSH still connecting ...
                                  │
                                  services.exposeOnChannelServer()
                                  registerChannel("system", ...)    ← too late, the request already timed out
```

**Root cause**: `ChannelServer` sent `Initialize` at construction time, so the renderer assumed the server was ready and sent a request immediately. But SSH had not finished connecting, the `system` channel was not yet registered, and the 1000ms timeout fired.

### Remote mode after the fix

```
Main Process                    Host Utility Process              Renderer
───────────                     ─────────────────                 ────────
fork host process ──────────→
                                parentPort.on("message")
                                  new ChannelServer(deferInit=true)
                                  ├── does not send Initialize
                                  │                                 ChannelClient: stays Uninitialized
                                  │
                                  await setupRemoteConnection()
                                    (SSH connection, maybe 2-5s)        DirectoryBrowser mounts
                                  │                                 useEffect → systemService.info()
                                  │                                 ChannelClient still Uninitialized
                                  │                                 request queues automatically for Initialize (no timeout)
                                  │
                                  services.exposeOnChannelServer()
                                  registerChannel("system", ...)
                                  server.ready() ─── sends Initialize → receives Initialize
                                                                     ChannelClient: Uninitialized → Idle
                                                                     queued request sent immediately ─ ─ ─ ─ ─ → system channel registered, handled directly
                                                                  ← ─ returns result ──────────────────→
```

## Fix

Add a `deferInit` option to `ChannelServer`:

- **Local mode**: send `Initialize` immediately at construction (behavior unchanged)
- **Remote mode**: do not send `Initialize` at construction; after all `registerChannel` calls complete, call `server.ready()` to send it manually

Files involved:

- `packages/rpc/src/channels.ts` — the `ChannelServer` constructor gains the `deferInit` parameter and a new `ready()` method
- `packages/rpc/src/logging-middleware.ts` — `LoggingChannelServer` passes through `ready()`
- `packages/desktop/src/host/index.ts` — remote mode passes `deferInit=true` and calls `server.ready()` after service registration
