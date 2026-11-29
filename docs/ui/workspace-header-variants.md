# Workspace Header Variants

## Objective

New Task Drafts and existing Task Use the same `WorkspaceHeader` The components and the same set of title bar layouts to avoid the draft maintenance of the second lightweight header, leading to the operation of the access, window control safety zone and drag-and-trucking.

## Status Model

```text
activeTaskId = null                       activeTaskId != null
        │                                        │
        ▼                                        ▼
WorkspaceHeader variant="draft"  ─────▶  WorkspaceHeader variant="task"
        │ Submit the creation task for the first time │
        └──────────── Same component instance / same layout skeleton ─────┘
```

- `variant="draft"`: Retain the Header height, drag area, Help, Terminal, Side Pane and Platform Caption menus; Do not display left task titles, editor selections and stable tab-dependent workspace/branch Context, Task More operations such as menus, logs, renaming, archiving, etc. The Header bottom cutline is transparent when Side Pane closes, and the default partition line is restored when it is expanded.
- `variant="task"`: Presentation complete Task Title, workspace/branch Context and Task Operations; Task More menus do not contain archives, which are available only in the sidebar (see [\_Other Organiser](./task-list-context-menu.md)).
- Drag and drag top Drup target controller exposed to main Composer, displays a mask only in Header and does not register the second attachment entry.
- Header's wrong boundary was reset only by workspace, and Draft first submitted `activeTaskId` Time cannot rebuild Header because of changes in reset key.

## Multi-Eternity Boundary

- Desktopend local and remote workspace uses the above variant model and continues to match macOS The following are some of the topics that have been discussed:
- Web Remotely uses the existing side pare overlay with replayable borders; No active desktop title bar is added and independent is not created Agent runtime.

## Receiving and Inspection

- New Task Page Exists `WorkspaceHeader[data-workspace-header-variant="draft"]`, the SidePane button can expand/release existing tabs.
- Draft Header does not show job titles, editor selections, Task More Menu and workspace/branch Context; Side Pane is transparent in the bottom cut and displays the default split line when you close.
- Initial submission for entry Task After, the same Header switch to `variant="task"`, the title bar height and right side share operational positions do not jump.
- Single-detected variant fax and Draft content cropping; Desktop E2E Overwrites Draft Header and Side Pane interactively.
