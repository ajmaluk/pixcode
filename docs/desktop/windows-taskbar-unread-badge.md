# Windows Taskbar Unread Badge (taskbar overlay badge)

## Background

Task completion plays a sound on desktop, but users listening to music or focused elsewhere easily miss it. A numeric badge on the taskbar app icon (like the macOS Dock badge) makes "how many completed sessions are unseen" visible at a glance.

The app-level unread-badge path already existed (renderer statistics → IPC → main-process aggregation → `app.setBadgeCount`), effective on macOS / Linux; on Windows, Electron's `app.setBadgeCount` is a no-op on that platform, and phase one deliberately kept the no-op (see `unreadBadge.ts`'s original comments and cases). This document is the phase-two Windows completion spec.

## Badge Semantics

- The badge number = **tasks newly completed during this app run that the user has not yet opened**. Unread items existing at startup do not light it — like the 2026-10-30 tray red-dot removal: badges report only "new things", and users should not see unclearable old badges at every boot (2026-11-05 product decision).
- Data shares a source with sidebar blue dots (host `projectService.readTree()`'s authoritative tree, counting only projects the sidebar actually renders and excluding orphans and soft-deleted items — they have no blue-dot landing point, and counting them would only produce ghost reminders of "badge without blue dot"), but counting semantics **fork** from blue dots: blue dots = all unread, badges = unread newly added this run. Historical unread at startup is a normal form (blue dots lit, badge 0), not a bug.
- **Boundary mechanism** (`mergeBaselineForHosts` / `countUnreadTasksSinceBaseline`, project-sidebar/view.ts): the baseline is a **per-host** Map — when a host first appears in the read layer's returned success set (`onlineHostIds`, explicitly passed through by `readProjectSidebarTree` → `mergeProjectTrees`, including hosts returning empty trees), that host's "unread task key → unreadAt" snapshots into process memory (module-level, anchored to the renderer process lifecycle, never persisted or written back, cleared on app restart; Provider remounts do not reset it). Counting thereafter = authoritative-tree unread tasks whose "key is absent from that host's baseline" or whose "unreadAt differs from the baseline value" — the same task completing again refreshes unreadAt and relights. Boundaries use task identity (deduplication keys), not time comparisons: remote workspaces' `unreadAt` is written by remote clocks, and comparing against local "startup moments" would be pierced by clock skew; identity comparison stays same-source throughout (two reads of the same tree) with no external variables.
- **Success signals must be explicitly passed by the read layer, never inferred from trees**: `mergeProjectTrees` still synthesizes projects from cached rows when remote reads fail (for sidebar display), so "projects in the tree" proves no read success; conversely, inferring success from "tasks entering the tree" is incomplete — empty-tree hosts (successful reads with no tasks yet) have no tasks, and their first new unread item this run would be skipped by counting for "host without baseline" then absorbed by the first baseline, swallowing the new event with badges stuck at 0. `onlineHostIds` therefore produces explicitly at read boundaries: local always succeeds, remotes follow `readTree` fulfillment (empty trees count), then converge by entry membership. Baseline snapshots traverse all tasks rather than display selectors — the latter exclude archived tasks, while unarchiving changes only `archived` without touching `unreadAt`; archived unread items outside baselines would be misjudged as newly completed at unarchiving and light badges.
- **Why per-host rather than one global snapshot**: directory trees backfill per host — remote Source Server connections complete after first reads (their cached project rows enter trees while offline but reads do not succeed), first reads may fail wholesale (trees still EMPTY), and remote failures fall back to local trees only. Global one-time snapshots are incomplete in these scenarios, misjudging late hosts' historical unread as "newly added this run" and lighting badges — exactly reproducing the "unclearable old badges at boot" this semantics eliminates. Under per-host baselines, late hosts' historical unread counts nothing in the frame their reads succeed (hosts without baselines), absorbed when baselines establish; hosts going offline and back online likewise do not false-report, while genuinely newly completed remote tasks in the meantime (unreadAt changes/new keys) light normally.
- Opening tasks decrements the number, and badges disappear at zero. It is not a historical completion total.
- Historical lesson: phase-one counting read the renderer session store's `workspace.taskListCache`, but that cache loads only active workspaces' lists — background workspaces showed blue dots while badges stayed 0. That path is deprecated (`lib/unreadTaskCount.ts` deleted), with the sync point moved to `ProjectSidebar` (the authoritative tree lives in `ProjectDirectoryProvider` context, unreachable from Root).

## All-Platform Unified Path

```
[Host] projectService.readTree() → ProjectTree.tasks[].unreadAt (tasks-index SQLite authoritative)
    │  ProjectDirectoryProvider (resident owner, authoritative tree in this context)
    │  host first entering tree: mergeBaselineForHostsInTree(tree)  ← per-host baseline (process memory)
    │  countUnreadTasksSinceBaseline(tree, baseline)        project-sidebar/view.ts
    ▼
usePlatform().syncWindowUnreadCount(count)                 IPC: pixcode:sync-window-unread-count
    │  (no-op on web; triggers only on tree refresh, no packets when counts are unchanged)
    ▼
[Main] desktopMainIpcPlatform.ts → handleWindowUnreadCountSync
    │  windowUnreadCountMap (per-window counts; cleaned on window close)
    ▼
syncApplicationUnreadBadge(map)                     desktopWindowLifecycle.ts
    │
    ├─ darwin / linux → app.setBadgeCount(total)            (existing behavior)
    └─ win32         → setOverlayIcon on each BrowserWindow (added here)
```

Statistics and sync paths are shared across all three platforms; only the main process's "last mile" forks by platform.

## Windows Implementation

Electron supports taskbar badges on Windows through `BrowserWindow.setOverlayIcon(image, description)` (Shell `ITaskbarList3::SetOverlayIcon`). Unlike `setBadgeCount`, **overlays do not render numbers**; badge images must be self-drawn.

- **Position**: overlays are fixedly drawn by the system at taskbar buttons' bottom-right (the same mechanism as Windows Update shields and Outlook sync states); the API has no position parameter and cannot draw top-right effects.
- **Appearance**: taskbar overlays provide native 1x (16×16) and 2x (32×32) `NativeImage` representations at Windows' fixed display sizes, no longer handing ordinary 32px hard-edged circles to the Shell for blind scaling. Red dots are pure red without strokes, 4× supersampled anti-aliased, with logical diameters around 7px. The same installer automatically selects canvas centers by system build at runtime: Win10 (build < 22000) anchors bottom-right inside canvases, compensating old taskbars' overlay landing points; Win11 (build ≥ 22000) centers inside canvases, avoiding secondary offsets from re-anchoring bottom-right after the Shell already placed them at icon corners. Accessibility descriptions still carry concrete counts (such as "3 unread tasks").
- **No tray badges**: Windows/Linux trays (`Tray`, the notification area at screens' bottom-right) keep original icons without synthesized unread red dots. Removed from 2026-10-30: tray red dots look "permanently lit" to users, conflicting with notification-area conventions of "red dot = new messages"; unread reminders are carried by taskbar overlays and in-app task-list blue dots.
- **Multi-window**: all windows uniformly display the global unread total (consistent with macOS Dock app-level totals and the intuition of "display as many as sessions completed"). Windows without taskbar buttons (CUA indicators, update-status windows, and other skipTaskbar windows) incur no side effects from overlay settings and need no separate exclusion.
- **Zeroing**: at `count = 0`, taskbars receive `null` images removing badges. Baselines die with processes: after app restarts, old unread items no longer light (see "Badge Semantics").
- **Performance**: badges change only on "task completion / user viewing tasks" at event-level frequency; badge images cache in memory by label, with single updates costing one table lookup + one Shell call.
- **Accessibility**: overlay `description` passes static English descriptions (the main process has no i18n pipeline; v1 does no localization).

## Platform Matrix

| Platform                | Mechanism                                 | Status                                                              |
| ----------------------- | ----------------------------------------- | ------------------------------------------------------------------- |
| macOS                   | `app.setBadgeCount` (Dock red numbers)    | Live; counts follow the new semantics (unread newly added this run) |
| Linux (Unity/KDE, etc.) | `app.setBadgeCount` (LauncherEntry D-Bus) | Live; counts follow the new semantics (unread newly added this run) |
| Linux (stock GNOME)     | System has no badge API                   | No badges                                                           |
| Windows                 | `BrowserWindow.setOverlayIcon`            | Added here; counts follow the new semantics                         |

## Tests and Verification

- Unit tests: App business unit tests are retired (see docs/testing/unit-test-quality.md), and this path has no engineering unit tests; historical cases for main-process pure functions (label parsing, win32-branch zeroing passing null) were removed with them, with behavior covered by manual acceptance.
- Manual acceptance (Windows): completing tasks → badges appear and count at taskbar icons' bottom-right with tray icons never carrying red dots; opening tasks → decrement; reading all → disappearance; multiple windows display the same total. Baseline semantics: launching with historical unread → badge 0 (blue dots may light); new task completions this run → lighting; baseline tasks completing again (unreadAt refresh) → relighting; app restart → badge zeroing. Host backfill scenarios: remote workspaces with historical unread coming online late after startup → badge stays 0 (blue dots may light); simulated first-read failure then recovery → badge stays 0; remote task completions this run → badge +1.
- E2E: taskbar overlays are OS Shell rendering that WebDriverIO cannot assert, covered by unit tests + manual acceptance (acceptance records in MR descriptions).

## Boundaries and Known Limits

- Overlays remain visible when windows minimize to taskbars (this requirement's scenario); if "close to tray" is supported in the future, hidden overlays become invisible and tray-icon prompts are needed separately.
- Mobile Web remote ends have no taskbar concept and do not apply; desktop badge statistics include remote workspaces' unread tasks (the same renderer store).
