# Windows MCP Job Object Process Containment (Prototype)

## Purpose

On Windows, create an independent Job Object for PixCode's local stdio MCP root process, and preferentially terminate that Job when the MCP closes. This can cover descendant processes created by the root during containment and reduce console processes left behind after Agent/MCP exits.

## Scope

- Only covers local stdio MCP started by the Agent-side `ProcessTreeStdioClientTransport`.
- macOS/Linux keep the existing process group cleanup logic unchanged.
- When Job Object creation or PID joining fails, continue using the existing `taskkill /T /F` fallback path.
- This prototype attaches after the Node SDK has already created the root, so it cannot guarantee covering descendants already created before attach; to guarantee complete coverage of all descendants, a native `CREATE_SUSPENDED → AssignProcessToJobObject → ResumeProcess` launcher is still needed later.

## Lifecycle Contract

```text
MCP start
  ├─ Non-Windows: existing process group path
  └─ Windows: SDK spawn root → try to attach Job Object → on failure keep taskkill

MCP close
  ├─ Windows Job exists: TerminateJobObject + CloseHandle
  └─ SDK pipe/transport cleanup still executes afterwards; Job failure does not block fallback
```

## Safety Boundaries

- Each MCP transport independently holds one Job and does not use a global Job, avoiding mistakenly killing other workspaces or MCPs.
- Only the transport's own root PID is used for attach, with no matching by process name or global process table.
- All Windows API call failures degrade to the existing reclamation logic and do not change non-Windows behavior.
- This prototype does not claim to eliminate the spawn/attach race; before productionization, Windows real-device tests must be added to verify that descendants created by the root after attach terminate with the Job.
