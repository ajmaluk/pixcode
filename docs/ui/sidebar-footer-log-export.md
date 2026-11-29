# Sidebar Footer Log Export

## Objective

The Lower Left Account menu completes the Export Log entry so that users can export diagnostic kits without having to enter the Windows Headbar menu or the system menu.

## Behaviour

- The portal is located in the support action area of the account menu and is in group with the " problem feedback " user community.
- Menu file reuse for Windows menus `titleBar.menu.help.exportLogs`, toast file reuse already `sidebar.exportLogs.pending`,`sidebar.exportLogs.error`.
- Reuse after clicking `platform.exportLogs()`, the desktop Main packs the log and displays the export results in the system file browser.
- Web End continues to use Platform Layer fallback, returns error displays when not supported toast, do not add desktop-only Branch.

## Achieved position

- Menu portal: `packages/ui/src/WorkspaceSidebarFooter.tsx`
- Share action: `packages/ui/src/lib/exportLogsAction.ts`
- Windows Titlebar menu reuses the same action: `packages/ui/src/WindowsCaptionMenuButton.tsx`
