# web-remote-control

Mobile remote control admission, device list, transport, and read-only pages.

The entry operates external state through auth/HTTP/location/storage ports; contract device grouping and cached display types do not depend on implementations. The entry's `AbortSignal` controls the current navigation; transport's socket/generation controls the connection. During suspend and original-socket probing, only raw frames from the currently valid paired socket enter the adapter and only its ACKs are allowed through; normal app data and new sends still require `paired`. Only frame parsing and independent request correlation are extracted, without creating a second recovery owner. Main/Host/CLI continue to own business state, and mobile remains replayable.

Bootstrap requests only read responses. After the version guard validates the current request generation and version, it synchronously commits acceptance side effects such as the view epoch via `onAccepted`; stale, disposed, or version-mismatched responses must not produce those side effects.

Invalidation notices are consumed idempotently per bridge identity, and the raw adapter's first `degraded` transition is the sole recovery entry.
A selected task during recovery is not lost due to missing bootstrap workspace candidates; absent targets are verified via existing Host task navigation,
explicitly offline candidates preserve disconnected semantics, and drafts without a `taskId` do not enter task navigation. Old `remoteSessionId` values must not be cached.
These recovery rules require explicitly providing `preferredWorkspaceKey`; cold start and full-page refresh reuse the initial selector, and when the old navigation target
is absent or offline, prefer a bridgeable workspace without issuing Host task navigation for the absent target.

Each bridge's RPC client is bounded by the lifecycle signal of the acknowledged adapter. `degraded`/`dispose`
terminates in-flight and uninitialized calls, making late responses invalid; suspend, brief disconnects, and replay on the same bridge do not revoke the signal.
Unsubmitted drafts are recovered by existing Composer failure handling, and registered commands continue to be reconciled via query/snapshot.

See [Relay V2 spec](../../../../docs/web-remote-control/relay-v2-pairing.md) for full semantics.
