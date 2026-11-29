# desktop-web-remote-relay

Isolate Main's HTTP, storage, and device WebSocket from the manager assembly.

Only index.ts/contract.ts is for external consumption. The manager still only owns the window runtime and attachment; the transport only owns the socket/generation. Storage only saves non-sensitive identities, clearLegacy merges concurrently and can be retried if it fails. Credentials are read from the injection port and HTTP errors only return classification.

For complete semantics, see [Relay V2 spec](../../../../../docs/web-remote-control/relay-v2-pairing.md).

## Notify owner

MobilePushConnection manages HTTP notification qualifications, execution ownership, and single reporting by account and environment, and does not establish WebSocket for notifications. The remote control transport is independently held by each window runtime and has nothing to do with notifications. Notification and remote control share the persistent device registration owner. When switching accounts or environments, the old request will be aborted and the execution ownership will be cleared. Repeated login notifications with the same account will not be cleared. After the event is attempted, the memory will be deduplicated, and no retries or reissues will be made. GET status negotiates HTTP capabilities, and POST events return processing receipts. The receipts do not represent delivery on the mobile phone.
