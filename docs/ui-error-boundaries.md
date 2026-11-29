# UI Error Boundaries

PixCode's React error boundaries have two layers:

- Root-level `AppErrorBoundary`: catches startup, Provider, and Root-level exceptions, avoiding a whole-window white screen.
- Local `ScopedErrorBoundary`: isolates areas such as sidebar, header, chat, terminal, side pane, and settings layer by fault domain within a workspace.

## Isolation Scope

Local boundaries are preferentially placed inside stable layout containers, avoiding fallbacks breaking structural components such as `ResizablePanelGroup`. For example, the terminal and side pane boundaries are placed in their respective `ResizablePanel` content layers, rather than wrapping the entire panel.

## Reset Key

When workspace-level isolation is involved, use uniformly:

```ts
const workspaceKey = workspaceIdentity?.trim() || workspacePath;
```

Different areas then append their own context keys:

- chat: `workspaceKey + activeTaskId`
- side pane: `workspaceKey + activeTabId`
- terminal/sidebar: `workspaceKey`

This way remote workspaces can be isolated by identity, while local workspaces continue to fall back to the real path.

## Logging

Local boundaries uniformly log `error` through `packages/ui/src/logger.ts`, with logs containing `scope` and the React component stack. Asynchronous errors such as event callbacks, Promises, and stream handlers are not caught by React Error Boundaries and still need explicit handling at the corresponding hooks or call sites.
