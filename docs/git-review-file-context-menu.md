# Git Review File Context Menu Spec

## Background

File rows in the Git review panel currently can only expand diffs. When reviewing a file, common next steps are locating the real file, copying its path, or returning to the left file tree to see its position in the workspace. The file tree already provides similar capabilities; this change connects the same file operations to Git review file rows.

## User Behavior

- Right-clicking a Git review file row displays a context menu.
- The menu includes: show in system file manager, copy file path, and show in file tree.
- Clicking the file row itself retains the existing expand/collapse diff behavior.

## Module Boundaries

- `GitPaneChangeCard` is responsible only for displaying file rows and menus and does not directly access Electron, `window.pixcode`, or file-tree state.
- `GitPane` resolves `GitPaneFileChange` into a file action target, including absolute path, workspace-relative path, and deleted state.
- Generic file actions are encapsulated in a UI hook that uniformly handles clipboard, system file manager, logging, and toast.
- `WorkspaceShellLayout` only receives the "show in file tree" intent and reuses existing `fileTreeOpenRequest` to open the left file tree.
- Platform capabilities continue through `IPlatformService`; the UI layer does not directly call desktop preload.
- The "system file manager" capability is explicitly passed in by the upper layer as a local desktop capability bit; inside the hook, remote workspace / deleted state judgments are layered on top, avoiding ordinary Web or mobile Web mistakenly touching local file-manager paths.

## Path Rules

- Real file-operation paths use `change.path`; if it is not an absolute path, join it with `workspacePath`.
- "Show in system file manager" opens the parent directory for file targets and the directory itself for directory targets; do not pass a file path directly to system default-open logic.
- Display paths continue to use `change.workspaceRelativePath`.
- Workspace isolation semantics follow `workspaceIdentity?.trim() || workspacePath`; identity is not treated as an actual file path.

## Platform Boundaries

- Local macOS desktop displays "Open in Finder".
- Local Windows desktop displays "Open in File Explorer".
- Local Linux desktop displays "Open in file manager".
- Ordinary Web, mobile Web remote control, and remote workspaces disable the system file-manager item and retain only copy path and file-tree reveal; disabling cannot rely only on `workspaceRemoteSessionId` and must also require the local desktop capability bit to be true.
- Deleted files retain copy path and file-tree reveal but disable the system file-manager item, avoiding attempts to open local files that no longer exist.

## Verification

- Local desktop: right-clicking a file row can copy the path, show in file manager, and jump to the file tree.
- Remote workspace / Web remote control: the system file-manager item is disabled, while copy path and file-tree reveal are available.
- Deep paths: the file tree should automatically expand parent directories and scroll to the target file.
- Run `pnpm typecheck` and `pnpm lint`.
