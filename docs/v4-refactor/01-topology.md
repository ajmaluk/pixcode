# Process scale-up: connecting isolation and separation CLI Authoritative facts

> Current fact (V4 wire v3): Desktop shared with mobile phone session/runtime Factual sources, but with separate connections, subscriptions and delivery strategies. Relay, desktopmain and renderer are not sources of conversation.

## 1. A chain of facts, two lines of delivery

```text
Desktop renderer / SSH/WSL/Docker window
  attachment A
  { connectionId=A, clientMode=desktop-continuous }
  profile=continuous
          │
          │ owned subscriptions only
          v
┌──────────────────────── Host process ────────────────────────┐
│ connection-scoped service facade                            │
│   A registry: sub-a1, sub-a2                                │
│   B registry: sub-b1                                        │
│ route(frame) -> attachment port of owner(subscriptionId) │
│                                                              │
│ owner / lease / stale-run: only responsible for cross-host commands and blocking request routing │
│ relay/main: authentication, pairing, heartbeat, payload/congestion signal transparent transmission │
└──────────────────────────┬───────────────────────────────────┘
                           │ stdio / @pixcode/protocol-v4
                           v
┌──────────────────────── CLI runtime ─────────────────────────┐
│ event log -> Projection -> per-subscriber publisher          │
│ CommandInbox FIFO -> queue/guided row/transcript             │
│ transcript / marker / child metadata: sourceCommandId        │
└──────────────────────────────────────────────────────────────┘
                           ^
                           │ shared-host attachment (no new runtime)
Mobile / Web remote        │
  attachment B             │
  { connectionId=B, clientMode=web-remote-replayable }
  profile=replayable
```

The same session can be subscribed to simultaneously by A. B. The meso frames that are seen at both ends can vary depending on the profile, but the final projection must be consistent by field; Slow consumption, resubscription or closure at any one end shall not replace or pollute the other.

## 2. Credible context

Every one RPC When creating an attachment, create a connection from a host that cannot be forged:

```ts
interface TrustedConnectionContext {
  connectionId: string;
  clientMode: "desktop-continuous" | "web-remote-replayable";
  deliveryProfile: "continuous" | "replayable";
}
```

Map is a fixed product boundary, not guessed by UI parameters or bottom sock type:

| attachment                                   | Trustable. `clientMode` | profile      |
| -------------------------------------------- | ----------------------- | ------------ |
| Local Desktop Window                         | `desktop-continuous`    | `continuous` |
| SSH / WSL / Docker Desktop Window            | `desktop-continuous`    | `continuous` |
| Cell phone. `/remote` shared-host attachment | `web-remote-replayable` | `replayable` |
| Web remote / relay WebSocket                 | `web-remote-replayable` | `replayable` |

`pixcode-server /ws` Fixed use of replayable; Even if the caller carries the old one. `x-pixcode-rpc-client-mode` Header, you can't raise the connection to continuous. Desktop server-remote Node host must first be protected by the existing server auth middleware `POST /api/rpc-host-capability` Request short-term, one-time randomity, then put it in. Node-only Header Connection Special `/ws/host`. Service consumption created after user trusted play attachment and still assigned new to the attachment `connectionId`.open/no-token Servers also follow the same visible application and one consumption process; No individual fake role or replaying capacity can get the trusted roll.

```text
Desktop Node host
  │ POST /api/rpc-host-capability (use server auth)
  v
Short-term capability ── First consumption ──> GET /ws/host ──> continuous trusted relay
       │                              │
       └─ Expiration/Replay: Reject └─ Server generates connectionId

Browser / any ordinary client
  └─ GET /ws (old mode header is ignored)──────────> replayable terminal
```

`hello/clientHello` Only free v3 consultation, connection identification and telemetry identity registrations are completed. Client can report stability `clientId` and the use of the use of `clientKind`, but cannot overwrite host injections `connectionId/clientMode/profile`. UI-facing `subscribe` No more acceptance. `deliveryProfile` or `clientMode`.

Connections, subscriptions, commands and caches of remote workspace continue to run through `workspaceIdentity` and `remoteSessionId`. I'm an I. D., key, all of them. `workspaceIdentity?.trim() || workspacePath`; Cwd only for file reading, writing and process `workspacePath`.

## 3. Connection-level subscription registration forms

host create independent registry for each attachment with a minimum index of:

```text
connectionId -> subscriptionId -> { topic, profile, visibility, state }
subscriptionId -> owning attachment port
```

Normative rules:

1. Resubscribe to the same connection for the same topic only to replace the old connection; Different connections are never interchangeable.
2. CLI The next line frame can only be written to own it `subscriptionId` the port. No workspace broadcast, no cell phones. subId Drops the desktop frame.
3. When antachment port is closed, handshakes fail or connections are recycled, the facade must be used once and for all of the subscription of the registry, and free the fragment assembly with the buffer.
4. reconstruction or CLI The client automatically resubscribes to the current valid base when the runtime epoch changes; epoch doesn't match to go snapshot.
5. `onSaturated/onDrained` is a connection-level stream-controlled signal. Cellular links are good. relay/main Passing to owning attachment, but relay/main Do not explain topic, seq, queue or snapshot.
6. Creates a printout before sending; I'll put the intimacy zone in. request-scoped post-response Outbox, anchoring `response -> initial notification` Write NDJSON. Even if two lines are in the same read, host/UI/task-index It's... ACK It's the only way to get to the front line. ACK Tie `subscriptionId` , and then release in original order to empty the only reference. task-index Overflow will empty the stage and mark the generation recovery-needed; host/UI . The physical status overflow formula remains in 04B. UI transport must also wait for store to write `subscriptionId` , and selects the name of the project to be delivered.
7. Unsubscribe must be fully generated by owned registry entry `{ topic, subscriptionId, connectionId }` route; CLI Publisher only delete three fully matching subscriptions, not naked `subscriptionId` Wide spread the net to multiple topics.

## 4. Attribution of authority

| Status                                         | Unique Authority Location                            | Other levels of responsibility                                          |
| ---------------------------------------------- | ---------------------------------------------------- | ----------------------------------------------------------------------- |
| session event log / projection                 | CLI                                                  | (b) Most only by road and boundary buffers; UI apply                    |
| Submitted busy/running Input                   | CLI `CommandInbox` / runtime queue                   | UI only keep optimistic overlay                                         |
| No draft submitted, scroll position            | Current Client                                       | I don't want to enter into the agreement.                               |
| The results of the campaign are not available. | CLI LRU + transcript/marker/child + discarded ledger | UI 24h sending reconciliation                                           |
| subscription buffer / fragment assembly        | Every connection/subscriber Fragile state            | Close or drop, restore by resonc                                        |
| owner / lease / stale-run                      | host route layer                                     | Guaranteed sheet owner, blocker response and cross host command correct |

V4 no longer goes past host runtime code queue. All submitted inputs, whether from desktop or cell phones, press CLI Serial admission enters the same order `CommandInbox` FIFO.owner/lease It can't be because shared-host Main path exists and deleted: remote workspace, bot/proxy It is still dependent on it, but it no longer has a second request.

## 5. Fork ' s process boundary

Running fork earlier stability, only CLI Inline copying stable transit, forrk point configuration and goal status before point:

```text
parent runtime (continue running) ── stable boundary ──> child transcript
shared workspace ── No rewind / No copy checkpoint ──> Share as is
parent queue/active/background/continuation ──X──> child
```

completed/idle Fork already worksspace checkpoint behavior does not expand. Running fork no entry `ensureNoActiveTurn` The legacy Bridge.

## 6. Three enforcement of door closures

This closed circle is delivered in the order of dependence, and the latter ban cannot be accessed by the sidewalk as follows:

1. ** Connections, subscriptions, frames and restorations**: Credible context, owned routing, 1 MiB physical frame, subscriber buffer and automatic resync.
2. **Authority input, queues and acquis**: harmonization CLI FIFO,`ConversationInputIntent`,`commands/query`,`sourceCommandId` And discorded.
3. **Stable fork**: only target resolver, running conversation-only Fork with duplicate child.

Final non-variable: each submission must and can only be made `queue / guided row / transcript / explicit rejected|failed|discarded` One of them;"UI has been emptied, but CLI There's no record of authority".
