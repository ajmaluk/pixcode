# Automations Main Window Drag Region

## Background

When the Workspace main view switches to `automations`, `WorkspaceHeader` is not rendered. Ordinary chat pages and draft pages rely on the `[app-region:drag]` area at the top of the header to drag the desktop window; after the scheduled tasks main view lacks this layer, desktop users cannot hold and drag the App at the top of the page.

## Specification

- The top of the desktop scheduled tasks main view must retain an `h-12` `[app-region:drag]` area, aligning with the title bar drag height of other main views.
- The scheduled tasks content area continues to scroll independently, without putting list cards, menu buttons, or create buttons into the drag area.
- Web / mobile remote control do not need desktop window dragging capability and do not add extra title bar height.
- If the scheduled tasks main view later restores a unified `WorkspaceHeader`, the independent drag placeholder should be removed to avoid double title bars.

## Edit Path Breadcrumb

The 48px desktop drag area of the workspace Automations main view also carries secondary page breadcrumbs. The list page has only the first level "Automations" and does not display it according to global rules; new and edit pages display "Automations > New task/task name". The first-level button calls the edit view's existing dirty-state return logic and cannot bypass unsaved confirmation. Mobile Web does not render the desktop drag bar.
