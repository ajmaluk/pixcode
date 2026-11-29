# Message Flow (current facts)

## Main path

```text
ConversationComposer / SessionPane
  │ createSession | sendText | other V4 command
  ▼
agentConversationTransport
  ▼
Host: sendConversationCommandV4
  ▼
the pixcode-cli for the workspaceKey
  ├─ command inbox ruling
  ├─ core execution
  └─ ProductProjection update
       │ snapshot / delta
       ▼
SessionDataLayer
  ▼
ConversationProjectionStore
  ▼
ConversationTimeline / Composer / StatusPanel
```

The UI does not call the legacy `sendPrompt()` to construct chat state, nor does it assemble messages from legacy task events. `IPixCodeTaskService` may still serve lists, metadata, or transition-compatibility surfaces, but it is not the source of truth for V4 conversation content.

## Input timing

```text
UI          Host             CLI inbox        Core/Projection
 | command   |                  |                    |
 |---------->| forward          |                    |
 |           |----------------->| validate/CAS       |
 |           |<-----------------| ACK                |
 |<----------|                  |                    |
 |           |                  |----execute-------->|
 |           |                  |<---events----------|
 |<========== snapshot/delta from conversation topic |
```

ACK and projection are two different semantics: ACK answers "was the command accepted/rejected", while projection answers "what is the product state now". The UI must ultimately converge on the latter.

## Multi-client delivery

- Desktop: `desktop-continuous`, subscribing directly to the live topic; after a disconnect it recovers by seq.
- Phone remote: `web-remote-replayable`, subscribing to the same Host/CLI through a shared-host attachment and retaining gap/snapshot recovery.
- The relay and Electron main handle only authentication, pairing, heartbeat, frame pass-through, and attachment scheduling; they own no conversation state.

```text
mobile /remote
  -> relay
  -> Electron main
  -> existing Host attachment
  -> existing workspace CLI
```

## SSH Remote Source routing

SSH remote workspaces are routed by the registry inside the window's single Host; Main forwards only connection-control requests and ports and does not change the V4 conversation fact chain:

```text
remoteSessionId A -- attachment A --┐
                                    ├-> Window Host / RemoteConnectionRegistry
remoteSessionId B -- attachment B --┘
                                    -> the one SSH connection / pixcode-server for the remoteHostKey
                                    -> the independent CLI/runtime for workspaceKey A/B
```

Every attachment carries an independent `attachmentId` and a trusted `clientMode`. A Renderer reload replaces only the corresponding desktop attachment; `DetachServicePort` releases only one logical workspace's RPC/subscriptions and does not destroy the window Host or an SSH connection still in use, nor does it bring phone replayable recovery semantics into the desktop continuous path.

## Key entry points

| Layer               | Current entry point                                                                           |
| ------------------- | --------------------------------------------------------------------------------------------- |
| UI pane             | `packages/ui/src/v4/SessionPane.tsx`                                                          |
| UI transport        | `packages/ui/src/v4/agentConversationTransport.ts`                                            |
| UI projection       | `packages/ui/src/v4/sessionDataLayer.ts`, `packages/ui/src/v4/conversationProjectionStore.ts` |
| Host service        | `packages/services/src/pixcode-agent/pixcodeAgentService.ts`                                  |
| V4 schema           | `packages/shared/src/pixcode-protocol-v4/`                                                    |
| CLI gateway/reducer | `apps/pixcode-cli/packages/bootstrap/src/pixcode-protocol-v4/`                                |
| Desktop host        | `packages/desktop/src/host/index.ts`                                                          |
