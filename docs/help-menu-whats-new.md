# Help Menu What's New

- The Desktop Help menu adds a `What's New` / `Changelog` entry.
- Links are uniformly routed by the main process according to the current app language: `zh-CN` opens `https://pixcode.uthakkan.in/cn/changelog`, and other languages open `https://pixcode.uthakkan.in/en/changelog`.
- Menu copy goes through `packages/shared/src/desktopMenu.ts`, and click behavior goes through `DesktopCommandIds.OpenChangelog -> desktopCommandHandlers.openChangelog`, avoiding URL rules scattered in menu templates.

## Workspace / Settings Question Mark Menu

- The Workspace header, new task header, and Settings page share the same question mark menu component.
- The question mark menu uniformly carries high-frequency help actions: issue reporting, product feature requests, user community, product documentation, and log export.
- Log export does not directly access Electron APIs at the UI layer and continues through `IPlatformService.exportLogs()` and unified toast state, ensuring Desktop / Web fallback boundaries are consistent.
- The Settings page places the question mark entry at the top of the right content panel and reuses the new task window button avoidance offset, avoiding click area conflicts with Windows / Linux self-drawn window control buttons.
- The Sidebar footer account menu no longer repeatedly displays issue feedback, user community, log export, and settings entries, avoiding the same set of actions appearing in two entries at the same time; the settings gear is retained outside the footer, and the account menu retains usage, theme, language, zoom, and login state actions.
