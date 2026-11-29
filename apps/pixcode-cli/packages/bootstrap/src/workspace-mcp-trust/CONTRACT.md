# Workspace MCP trust

The target Host holds user domain records. `inspect` does not connect; `decide` rereads the exact declaration within the lock and writes atomically;
`allows` rechecks during connection admission; `guard` wraps the entire MCP lease to protect connections, reuse, tools and resources.
Unknown, stale or corrupt records are rejected by default. Plug-ins and user-level ordinary MCPs are not included in the review scope of this module.
In-session requests, status queries, and underlying automatic reconnection reuse the memory access results of this gate.
Revocation and configuration changes take effect when creating/restarting a session or explicitly reconfiguring a connection; prompt refresh does not change existing authorizations.
Explicit disconnect, shutdown, and gate invalidation immediately prevent use; committed side effects are not rolled back. The UI only accepts summary, source and desensitization statements.
Full spec: `docs/runtime-tools/mcp-status-list-control-plane.md`.

The optional AbortSignal of `guard` only invalidates the current gate and does not close the shared raw lease; it sets the owner serial cleanup and then hands it to the next workspace.
Subscriptions released by subscriber are not subject to execution authorization interception. Invalid claims do not provide review summaries, and normal user sources are not affected by project read errors.

Optional `onAdmissionChanged` receives pending review count, collection summary and workspace identity. guard's
`refreshWorkspaceTrustAdmission` serially rereads and publishes changes, only updates the session prompt, does not connect, and does not grant permissions.
After closing the gate, it will no longer be published, and no event will occur for the first time if there are no items to be reviewed; the authorization record is still the only source of authorization execution.
