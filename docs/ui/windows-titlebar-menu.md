# Windows Titlebar Menu

## Objective

Enable a top-top menu on the Windows desktopend, which will be commonly used `File / View / Help` Actions are placed in the top bar of the workspace while keeping the system window control button.

## Achieved

- The main window on Windows should read `titleBarStyle: "hidden" + titleBarOverlay` Keep it. `backgroundMaterial: "acrylic"`.
- Add Unique Main Process `executeDesktopCommand` command entry, the original application menu and the top menu of the commander are implemented in the same set of actions.
- UI'S HERE. `WorkspaceHeader` Center Windows/Linux Desktop End Condition Rendering `WindowsCaptionMenuButton`Pass. `IPlatformService.executeDesktopCommand()` Call the main process command.
- New task drafts do not render complete `WorkspaceHeader`but Windows/Linux The desktop end still needs to keep the top right corner, the Terminal Switch button and the merge menu button. UI Render shared Terminal entrances in the Shell outer titlebar area in order with `WindowsCaptionMenuButton`, restore desktop window level entrance only, and do not restore workspace path, branch and task-related header content. Windows Draft Merge Menu button to maintain the size, angle and hover style of the session task header entry, but remove the left border without extra drawings on the outer layer `bg-background-win-alt` or `border-b border-border`, avoid creating separate colour blocks in a transparent title area.
- Linux Consolidated Menu Layer for New Task Drafts retains Linux Title Bar surface styles, used in lower left corner `rounded-bl-xl`, and the right side of the self-drawn window button area forms the same level.
- New Task Draft State Do Not Render Full on Desktop End `WorkspaceHeader`, but lightweight at the same layout `<header class="h-10 [app-region:drag]">` as a drag area in the title bar. The header participates in the vertical layout of the main content, avoiding the use of absolute overlay to cover ChatView, while still below the click level of the top right window menu.
- Check for an update menu item subscription `IPlatformService.onUpdateStateChanged()`, and then pass when the menu opens `IPlatformService.getUpdateState()` Actively pulls the current status. Main process `electron-updater` Status will pass. `PlatformChannels.UpdateStateChanged` Keep synchronizing to renderer, so Windows' own drawing menus can match macOS The primary menu displays the check, download progress and reboot installation status.

## Current Menu Item

- Merge Menu: New task, Open Workspace, Open in File Explorer, About PixCode, CHeck for Updates (state and percentages displayed in check/download), Feedback, Community (when available), Export Logs, Toggle Development Tools (developmental), Resources Manager (resource manager, developmental), Close Windows

## Windows Workspace Outside

### Product syntax

System window shape by Windows/DWM It was decided that renderer would be responsible only for the content panel of the work area. You can't just press both. `isWindowsDesktop` Merge, otherwise Windows 10 and Windows 11, regular and maximized windows will pollute each other.

| System & & Window State                 | System Window Appearance            | Workspace Content Panel                                                                                                                                   |
| --------------------------------------- | ----------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Windows 11 Normal Window                | DWM Angular Angle                   | Keep rounded and full weak borders                                                                                                                        |
| Windows 11 Maximize                     | DWM Straight angles on the outside. | (a) The content panel is synchronized to a straight angle; Remove the top, right and lower border of the external window and keep only the left partition |
| Windows 10 Normal/Maximizing            | Protometric angle of system         | Only the right side of the exterior of the posting system will be replaced by the straight angle; Keep a full weak border and an internal left corner     |
| Windows capabilities unknown/IPC Failed | Not confirmed                       | Keep the round angle and complete weak border before changing, without miscalculating the unknown status as Windows 10                                    |
| macOS Linux, Web, cell phone, Web       | This function does not belong to    | Keep existing styles and responsive overlays                                                                                                              |

With Windows built `>= 22000` As Windows 11 original rounded capacity boundary. bueld and maximise state read by the Electron Main process, by preload and `IPlatformService` Injection of UI; UI does not directly read Node or `window.pixcode`.

Windows 11 When Maximizing, renderer content panel with DWM The outer contour is uniform using the straight angle. This function does not change the system window form by pseudo-maximizing, sape, or modify work area bases.

### Status Link

```text
Windows build ───────────────┐
                             v
BrowserWindow maximize/unmaximize -> main calculates window appearance status
                                      |
                                      v
                         preload IPC query + status event
                                      |
                                      v
                           IPlatformService(desktop)
                                      |
                                      v
                           useAppChromeState(UI)
                                      |
                                      v
                     WorkspaceShellLayout style matrix

Web/Mobile Web -> IPlatformService fallback -> Do not enter Windows style branch
```

### Impact & No Variables

- Direct impact: desktop main window state, desktop preload, shared platform interface, working area shell exterior style.
- Must check: Windows 10/11 x Normal/maximizing four combinations, and the initialization path of the window for the first maximum load.
- does not affect: Titlebar button command, Agent/session, desktop continuous stream, mobile remote recoverable link.
- No new permanence: maximise status by `BrowserWindow` Holds in real time, the subscription changes after the first query.
- Windows Snap does not match the full screen `BrowserWindow.isMaximized()`, keep the normal window style this time, without claiming to change these states DWM Exterior contour.

### Examples of acceptances

1. The Windows 11 normal window still displays the original window rounded and the content panel maintains the existing rounded and weak border.
2. Windows 11 Maximises the four corners of the content panel with a straight angle and no extra top, right, bottom sides on the outside of the window.
3. Windows 11 Styles immediately follow and do not need to be refreshed when switching between maximization and reduction.
4. Windows 10 Normal and Maximise does not simulate right-side outer corners, while retaining the original upper, right and lower weak borders.
5. Window capability query failed or Bridge was not available to keep pre-change styles and do not blink to Windows 10 styles.
6. macOS, Linux, Web and mobile phones.
