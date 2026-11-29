# Web Embedded Browser Capability

## Background

Current right side browser tab depends on Electron `webview`, suitable for the desktop end. Web app and mobile phones operate remotely in the ordinary browser environment, and this version does not support embedded browser labels, nor should it show the entry that will create the label.

A similar boundary already exists in the project: the Webend was passed when opening the workspace `preferDirectoryBrowser` Walking to directory selection UI; Keep the desktop end moving `platform.selectDirectory()` . The system directory selection box. Browser capabilities should also use the same platform capacity boundaries, rather than writing piecemeal judgements in individual buttons.

## Objective

- Desktop Electron continues to display and support the right browser label.
- Web app / Cell phone does not show the Browser tab entry much.
- The command center is not registered. `toggle-preview` and `add-browser-tab` This browser command.
- Deep Browner Tab creates a echo that does not create side pane Browner tab in the shell that does not support embedded browsers.
- Normal external link clicks can still be opened in the new tab of the Web Browser, which is not equal to PixCode Embedded browser function.

## Status Link

```text
Root platform props
  |
  |-- Desktop: supportsEmbeddedBrowser = true
  |       |
  |       |-- QuickPick registers browser commands
  |       |-- Side pane launcher/menu shows Browser
  |       |-- useAppPanels creates browser side pane tabs
  |
  `-- Web / mobile: supportsEmbeddedBrowser = false
          |
          |-- QuickPick omits browser commands
          |-- Side pane launcher/menu omits Browser
          |-- useAppPanels ignores browser tab creation requests
          `-- URL opening falls back to browser window.open
```

## Impact

- `packages/ui/src/root/types.ts`: Root/App Props adds embedded browser capabilities switches.
- `packages/ui/src/App.tsx`: pass the power to quick pick, panel hook and shell playout.
- `packages/ui/src/hooks/useAppPanels.ts`: Disable creation of Browner side pane when not supported.
- `packages/ui/src/quickpick/quickPickCommands.ts`: Registration order based on ability.
- `packages/ui/src/app-shell/AnimatedSidePanePanel.tsx`: Rendering according to ability open-tab and add a number to the menu entry.
- `packages/web/src/main.tsx`: Web Root Entry Visibility Statement `supportsEmbeddedBrowser={false}`.

## Authentication

- Single-check to overwrite a quick pick without a browser command when an embedded browser is not supported.
- Single-covered side pane open-tab launcher does not return the browser entrance if the embedded browser is not supported.
- Implementation `pnpm typecheck`.
- Implementation `pnpm lint`.
