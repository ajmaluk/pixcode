# web-remote-relay

Defines relay V2 messages, HTTP structures, and connection lifecycle rules.

`contract.ts` holds the wire schema and error classification; `domain` only computes backoff and heartbeat intervals, while `adapters` own the timers. Each transport exclusively owns retry/heartbeat, and `stop` clears both timers. Must not log JWT/tokens or hold task/workspace state.

For full semantics, see [Relay V2 spec](../../../../docs/web-remote-control/relay-v2-pairing.md).

## Mobile Notifications

`mobilePushEventSchema` / `mobilePushRunSchema` only describe HTTP notification payloads and do not enter Relay WebSocket messages. `collectMobilePushEvents` only classifies admitted online state transitions and does not handle initial/recovery or IO.
