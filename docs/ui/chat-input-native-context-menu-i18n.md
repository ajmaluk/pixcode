# Desktop-end input box right-click menu internationalise Spec

## Background

The right-key menu of the desktop input box is monitored by the Electron main process `context-menu` Dynamic post-incident ejection. Electron is only set before menu items `role`, No Settings `label`, therefore, the case Electron/Operating system default language determination, possibly with PixCode The language currently used is not consistent.

## Objective

- The right-key menu (withdrawn, redo, cut, copy, paste, delete, select) of the desktop side to edit text input boxes uses the current locale file.
- Keep Electron `role` and `editFlags`, does not change the original editing behaviour and disable.
- When you apply the switch to the language, the next time you open the right-key menu, you use a new language, and you do not need to restart the window.

## Non-target and border

- Do not modify your cell phone Web/A remote Web browser right-hand key menu; This menu is controlled by a browser and applications cannot be injected directly into the application file.
- Do not change the input box right-key menu to React/DOM Custom menu.
- Do not change the selected text, the built-in browser or other right-key menu of the terminal.

## Achieving constraints

- Menu tab reuse `packages/shared/src/desktopMenu.ts` . The desktop menu list.
- The right-click menu is created by reading the latest applicable language through the locale getter, instead of fixing the language when the window is created.
- `Delete` Complements a stand-alone desktop menu message id to ensure that all operations in the right-key menu are documented in Chinese and English.

## Acceptance and inspection standards

1. `zh-CN` The menu of the right-click of the next edit input box shows: Undo, Redo, Cut, Copy, Paste, Delete, Select.
2. `en-US` Below: Undo, Redo, Cut, Copy, Paste, Delete, Select all.
3. For each menu item `role` and `enabled` Maintain status as it stands `ContextMenuParams.editFlags` Results.
4. Locale getter reads on the popup menu, so the switch to the language does not have to rebuild BrownerWindow.
