# Remote Workspace Session in a Workspace Window (Current Facts)

A remote workspace opens as a logical session/tab inside the current workspace window; no separate BrowserWindow is created for each workspace. Local and remote scopes are uniformly carried by that window's sole Window Host. SSH shares Host-internal connections by `remoteHostKey`, WSL shares Host-internal connections by `normalized(distro,user)`; Docker/Server use dedicated connections but do not create additional Host PIDs.

```text
Workspace Window
  └─ Window Host (sole PID)
      ├─ LocalSource -> local workspaceKey -> local pixcode-cli
      └─ RemoteConnectionRegistry
          ├─ shared SSH connection (remoteHostKey)
          │  ├─ remoteSessionId A -> ssh workspaceKey A
          │  └─ remoteSessionId B -> ssh workspaceKey B
          ├─ shared WSL connection (normalized distro/user)
          │  ├─ remoteSessionId C -> wsl workspaceKey C
          │  └─ remoteSessionId D -> wsl workspaceKey D
          ├─ dedicated Docker connection -> docker workspaceKey
          └─ dedicated Server connection -> server workspaceKey
```

## Identity and Routing

- `workspaceIdentity` represents isolation identity; `workspacePath` represents the real path in the target environment.
- Session, tab, CLI, cache, queue, history, and remote-control keys use `workspaceKey = workspaceIdentity?.trim() || workspacePath`.
- File operations and command cwd use `workspacePath`.
- Remote workspaces must pass uniformly constructed `workspaceIdentity`; remote control must also pass `remoteSessionId`.
- The renderer selects workspace scope through the workspace service resolver and cannot match by path alone.

## Lifecycle

```text
select/connect remote workspace
  -> establish remote workspace scope
  -> register workspaceIdentity + remoteSessionId
  -> Main forwards request to the window Host
  -> Window Host allocates remoteSessionId and resolves/creates connection
  -> Window Host creates identity-validated scoped attachment
  -> pane subscribes session projection
  -> mobile may attach to the same Host/CLI
```

Closing a pane or switching workspace should not mistakenly kill another workspace's CLI; closing a single attachment does not destroy the Window Host or connections still in use.
When a WSL logical session closes, the corresponding runtime is released by workspace generation, and a 60-second idle TTL is retained after the last owner disappears; Docker/Server dedicated connections are reclaimed by logical session lifecycle. Main/relay only handle connection requests, ports, and attachment scheduling and do not copy remote session state.

## Regression Boundaries

- Same path but different remote identities must be isolated.
- Desktop continuous and mobile replayable must connect to the same workspace CLI.
- After switching workspace, file/terminal cwd uses the new `workspacePath`, while cache and session are isolated by workspaceKey.
- Mobile must not start an independent Host or Agent runtime; it can only attach to the existing scope of the desktop window's sole Window Host.
- The Window Host registry is not shared across BrowserWindows, avoiding identity, ports, and fault domains crossing window boundaries.
