# Local Workspace Path and Cold-Resume Identity Boundary

## Status

- Type: Bug fix specification
- Impact surface: desktop local workspaces, CLI session persistence, V4 conversation cold recovery
- Does not change: remote workspace identity, or delivery semantics for desktop `desktop-continuous` and mobile `web-remote-replayable`

## Problem

Local workspaces may omit `workspaceIdentity`; the identity key follows the existing rule:

```text
workspaceKey = workspaceIdentity?.trim() || workspacePath
```

The `workspacePath` obtained by the user from the directory picker may retain a trailing `/`. That value is used for workspace identity state such as provider registry, tabs, and task index; when the CLI creates the runtime, it uses `path.resolve` to obtain an execution directory without the trailing `/` and writes the execution directory back to the session's `path` / `directory`. After CLI restart, V4 cold recovery rebuilds the workspace reference only from the path in the session, so the same local directory has two exact keys:

```text
Current attachment / provider registry   /home/user/project/
Session cold-recovery path                    /home/user/project
```

This is not a problem in the provider catalog lookup stage; workspace identity information is overwritten by the execution path at the runtime and persistence boundary.

## Semantic Boundary

`workspacePath` and `workingDirectory` must be stored separately:

```text
Directory picker / current attachment
  workspacePath: /home/user/project/
             |
             +--> workspaceKey / provider registry / task index
             |
             +--> AgentRuntimeConfig.workspacePath
                        |
                        +--> session.path + session.directory (identity recovery)

Execution chain
  workspacePath: /home/user/project/
             |
             +--> path.resolve(...)
                        |
                        +--> workingDirectory: /home/user/project (cwd / files / Git)
```

- `workspacePath`: retains the actual path representation passed by the caller and is used for local workspace identity recovery.
- `workingDirectory`: may be normalized and is used only for execution semantics such as command cwd, file reads/writes, and Git.
- Do not globally normalize `workspaceKey`, avoiding migration or breaking existing persisted keys such as tabs, task index, and provider registry.

## V4 Cold Recovery

Conversation subscribe is already inside a trusted workspace attachment and must pass the current `workspace` reference to cold recovery:

```text
desktop / web attachment
  -> v4/conversation/subscribe { sessionId, workspace }
  -> ColdSessionResumeCoordinator
  -> activateSessionForResume({ sessionId, workspace })
  -> provider registry hits by current workspaceKey
```

Priority:

1. The `workspace` carried by the current subscribe;
2. Only when the caller has no workspace context, fall back to the persisted session's `path` / `directory`.

This both fixes persistence information for new sessions and immediately recovers historical sessions already written by older versions with paths lacking a trailing `/`.

## Acceptance Scenarios

1. When a local workspace path has a trailing `/`, new session persistence retains that path while runtime cwd remains the normalized path.
2. When a historical session is recorded without a trailing `/` and the current attachment has a trailing `/`, cold recovery uses the attachment workspace, the provider model is available, and messages can continue to be sent.
3. Compatible calls without current workspace context can still recover from the session persisted path.
4. Remote workspaces continue to fully carry `workspaceIdentity` and `remoteSessionId` and are not isolated by `workspacePath` alone.
5. Desktop continuous and mobile replayable only share workspace reference pass-through and do not change snapshot, gap, queue, or message delivery boundaries.
