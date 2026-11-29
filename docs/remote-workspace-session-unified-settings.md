# Remote Workspace Session Unified Settings

## Background

Previously, workspace session-related state was scattered across three fields:

- `lastOpenTabs`
- `remoteWorkspaceHistory`
- `lastWorkspaceSession`

This caused the recovery, reconnection, and removal flows to maintain multiple sources of truth, easily leading to state drift.

## Current Structure

Only `lastWorkspaceSession` is retained, unified:

```json
[
  {
    "kind": "local",
    "workspacePath": "/Users/dev/PixCodeProject/3DAutoSnake"
  },
  {
    "kind": "remote",
    "workspacePath": "/home/ubuntu",
    "workspaceIdentity": "remote:docker:pixcode-ssh-container:/home/ubuntu",
    "target": {
      "kind": "docker",
      "container": "pixcode-ssh-container"
    },
    "lastOpenedAt": 1776220448653,
    "lastConnectionStatus": "failed",
    "lastConnectionError": "..."
  }
]
```

Notes:

- A `local` entry only saves the local workspace path
- A `remote` entry simultaneously saves the remote target, identity key, and most recent connection status
- `workspaceIdentity` is still retained, for remote workspace isolation and deduplication

## Migration Strategy

- When reading the old `setting.json`, migration happens automatically during schema parsing
- The old `lastOpenTabs` is converted into `local` entries
- The old `lastWorkspaceSession.remote(historyId)` is expanded, together with `remoteWorkspaceHistory`, into complete `remote` entries
- The migrated runtime object no longer exposes `lastOpenTabs` / `remoteWorkspaceHistory`

## Recovery and Removal Rules

- At startup, tabs are restored only according to `lastWorkspaceSession`
- A remote workspace is only restored as a "disconnected tab" and no longer automatically reconnects in the background
- When the user closes a remote tab, it is treated as explicit removal:
  - Delete it from `lastWorkspaceSession`
  - Clean up the corresponding SSH credential key (if it exists)

## Reconnection Rules

- A remote workspace only allows the user to manually click reconnect in the sidebar
- After manual reconnection succeeds, update the corresponding `remote` entry's `lastOpenedAt` / `lastConnectionStatus`
- After manual reconnection fails, only update the failure status and retain the tab, making it convenient to continue retrying manually
