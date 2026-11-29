# Conversation Execution Telemetry Contract

The single state owner is the live fact aggregator for a single workspace; it only produces metrics and never accepts or reorders business inputs.
Events are emitted through the injected reporter; `shared` does not depend on UI, Node I/O, or networking. Desktop UI keeps the ARMS adapter,
while QR remote control execution services only emit completion/step events. Input sources are fixed by command; snapshot/replay does not backfill telemetry.

See [Conversation Telemetry Specification v4](../../../../docs/monitoring/conversation-telemetry-v4.md) for protocol and acceptance details.

Main injects `trackPendingReport`, and the dispatcher synchronously registers the full delivery Promise when receiving an event.
Shutdown waiting and timeouts are managed solely by TelemetryCore; the dispatcher does not maintain a second pending set or shutdown timer.

First-token attribution is frozen exclusively by this owner. Legacy strict fact channels must not add fields; independent `admission` and
`model.request.metrics` converge through the App-internal `ConversationTelemetryInput`, reusing the existing bounded buffer.
Supplementary notifications sharing the same `eventId` as the original fact are deduplicated per channel, and token metrics are never double-counted.
Targeted timing test entrypoint required for this review:
`pnpm exec vitest run --config packages/shared/vitest.config.ts`. The config only discovers
`packages/shared/test/messageTelemetry.test.ts` and does not re-enable the full App unit suite.
