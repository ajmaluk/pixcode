# Session execution public material

The native V4 handler once obtained the request authentication projection and final lease from the old protocol directory, causing the protocol dependency direction to be inverted. The two entrances share the protocol-independent capabilities here, and the old protocol only retains re-export to be compatible with existing callers.

The session record is always the sole owner of residencyFinalizationCount; leases do not replace Core's command admission and busy/idle. Authentication materials are only frozen for the current execution and cannot be added to persistent intents.

```text
Entrance → Copy this round of authentication → The original record holds the lease synchronously → Execute/fail → Idempotent release
```

No queues, caches, timers, or second copies of session state are created. Synchronous exceptions and asynchronous failures retain the original error.

Active restart cancels the execution first, and then waits for the lease of the original record to return to zero through `waitForSessionResidencyFinalization`. The waiter only observes the original count, does not own the second life cycle state, and does not release it safely through timeout judgment.

## Current task approval switching permissions

Core's `grantPermissionMode` is the task authorization entry, runtime exclusive permissions, authorization events and fixed target queues. The selected guarded/yolo is written via the same transaction: the receipt schema is owned by the CLI contracts and the queue library is owned by the SQLite adapter. The original receipt key remains compatible, and retrying cannot replace the submitted mode. Bootstrap broker only transfers the interaction of the current session and waits for the projection to be submitted, without saving permissions.

When the draft does not have a session parent row, only the memory and release authorization events are updated; the first batch is saved according to the current configuration. If the external activity has started to persist, authorization waits for the same Promise in transit before determining the path. Formal sessions retain execution/receipt atomic transactions; repeated approvals reuse the original events without expanding the target or covering subsequent user selections. If cancellation or persistence fails, the release will not be successful; if release fails, the original authorization will be retained for retry.

```text
Approval → runtime → waiting for persistence → draft memory / formal transaction → authorization event → original projection submission
```

The entry point is retained in Core, reusing the original runtime internal dependencies without introducing reverse dependencies through the Bootstrap facade. For regressions see `core/tests/permission-full-access.test.ts` and `bootstrap/tests/draft-permission-full-access.test.ts`.
