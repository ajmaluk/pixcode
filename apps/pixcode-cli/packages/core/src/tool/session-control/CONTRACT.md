# Session control tool boundary

The trusted startup assembly injects `SessionControlBinding`. The CLI and App use the facade, input schema and result schema of the core package respectively. The tool only performs verification, call and result mapping, and does not access storage, network or runtime implementation.

```text
start binding → root runtime → registry/executor → tools → core facade → production port
```

The tool name does not have the running location prefix: there are 8 independent CLI registrations (ListSessions, ReadSession, CreateSession, ForkSession, SendToSession, WaitSessions, InterruptSession, RenameSession), and the App also registers ListProjects, OpenSession, SetSessionArchived, and SetSessionPinned. The tool with the same name selects the CLI or App variant (`sessionControlToolsByKind`) by trusted binding, and the first assembly and branch refresh use the same runtime recorded running position without falling back to the other. The permissions rule is named `session_control.<method>`. Parameters pointing to an existing session can be passed as a complete reference or `sessionId`. Models cannot select sources, callers, or authorization scopes. The handler checks the root session and runtimeScope again; the subagent does not inject control.

All tools are deferred and have searchHint. Read and wait are readOnly / none; the rest are system and needsApproval, arbitrated by the existing executor permission process. The resulting budget was 32 KiB, and artifacts were exceeded. Canceling wait does not stop the target; write requests that may have been admitted must be reconciled using the original requestId.

The test entrance is `packages/core/tests/session-control/tools.test.ts`; the same directory contract.test.ts verifies the limited collection.
