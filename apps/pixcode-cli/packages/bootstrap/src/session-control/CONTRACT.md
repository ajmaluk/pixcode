# App session control reverse client

`createAppSessionControlBinding` binds the root session and workspace at the trusted protocol initiation boundary. It implements the core `AppSessionControl`, only maps a dozen limited actions to the shared `appControlProtocol`, and does not create App runtime, product queues or caches in the CLI.

```text
Root tool → shared strict RPC schema → existing requestClient → Host connection verification → App owner
Cancel → appControl/cancel → Releases subscription to this call; does not stop target execution
```

Only injected if the Host response in `session/requestRuntimePreferences` explicitly states `appControlEnabled: true`. Old Host, no Host, and explicit shutdown do not register App tools. Subagent, workflow child, nested workflow child, and selection side chat do not inherit ports; the fork's parentID only represents the historical source and can still be bound as an independent root.

callerSessionId is fixed to take the startup binding, callId/turnId/traceId comes from the tool execution context. Host re-establishes authorization and Source through the actual connection; the client does not pass the permission mode or approve for the target. Errors keep core stable code; transport disconnects and unknown responses do not automatically fall back.

Tool cancellation or 310 seconds wait for the budget to end only cleans the current call. The write request may have been accepted, and the caller needs to keep the requestId for reconciliation. Read without navigation and do not mark as read. Desktop continuous and mobile replayable continue to be delivered by the original Host owner.
