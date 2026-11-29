# Desktop unread badge (retired, merged into the new spec)

This document is a v0 draft; the implementation corresponding to its data-flow description (`countAllUnreadTasks`, `useRootPlatformEffects`, `unreadTaskCount.ts`) has been deleted. For the current facts, see [windows-taskbar-unread-badge.md](windows-taskbar-unread-badge.md):

- The unread authority remains the tasks-index `unreadAt`; automation terminal states are persisted by the host `setTaskUnread` and cleared by `useWorkspaceTaskNavigation` after the user clicks — this constraint remains in effect.
- Count synchronization path: `ProjectDirectoryProvider` counts unread items in the authoritative tree → `syncWindowUnreadCount` → the main process branches by platform (win32 overlay / darwin and linux `setBadgeCount`).
- The badge semantics are now "unread items newly added during this app run" (a per-host baseline boundary), no longer this document's "all background-completed unread items".
