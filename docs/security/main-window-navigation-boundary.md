# Main Window Navigation Boundary

> Status: Navigational guards Implemented (2026-11-16, 2026-11-17 additional update status window); There are other internal work orders for deep defense. ZP-20261105-19(Main window navigation unsegregated leads to preload abuse)ZP-20261110-03(Sustained) RCE)

## Background

- Main Window `BrowserWindow` It's... `webContents` Use `window.pixcode` Preload, pass. `contextBridge` Exposure MCP User directory reading and writing, local file opening, temporary file writing, etc. IPC(`packages/desktop/src/main/desktopWindowChrome.ts` Create `webPreferences.preload`;`packages/desktop/src/preload/index.ts` It's... `exposeInMainWorld("pixcode", ...)`).
- preload bound to `webContents`, do not change with the page origin. Once the main window is navigated to a remote page, the page can also be called `window.pixcode`.
- From Mermaid in Markdown SVG `<a xlink:href>` Pass. `dangerouslySetInnerHTML` Injection ()`packages/ui/src/components/ai-elements/mermaid-block.tsx`), unapplied link components. Click on Chromium to do top-level navigation in the main window, through which the author of the document can bring the user to any page.
- Before the fix, the main window was only `setWindowOpenHandler` Intercept new windows without any navigational guards.

## Boundary of confidence (expected behaviour)

- Mount `preload/index.cjs`(window.pixcodeThe windows have navigational guards, and currently include:
  - Main window`createBrowserWindow`,`desktopWindowChrome.ts`);
  - Update Status Window`index.ts` Medium `windowKind: "update-status"`). Both call the same. `guardWindowNavigation`, adjudicative function `isAppOriginMainWindowUrl` Don't copy.
- The top-level navigation of the above-mentioned window allows only the application of its own rendering portal:
  - Production packages:`file://` Down `renderer` Documents in directories;
  - Development State (D)`!app.isPackaged` And it exists. `ELECTRON_RENDERER_URL`: The address of the origin. and `desktopHostProcess.ts` The loading conditions are consistent and the production package ignores the development address of the inheritance.
- All other top-level navigators. `preventDefault`, and record a warn log (excluding URL).
- Subframe is not in the range of this guard.`nodeIntegrationInSubFrames` Preload not injected trame, application (`web-preview.tsx`,`CloudDialogHero.tsx`) Keeps the original act.
- `<webview>` best (inline browser, coding) Plan, Rewards, Plugin Box) is independent `webContents`Follow their respective tactics and are not influenced by the guards.
- Remote links are prevented from intercepting silently and are not automatically removed (to be decided). How the link is opened is the responsibility of the UI layer. See the next sheet.
- Intercepted navigation does not replace pages and therefore does not affect the ability to be attached to the current renderer. App Control Navigation`OpenSession`) enter the renderer register only if the main frame navigation is actually submitted (`did-navigate`) or renderer process not valid on exit, not starting with navigation: Electron 44 against `will-navigate` The intercepted navigation is still in the first place. `did-start-navigation`, pressing the navigation to fail will keep the App control navigation back after the intercept. `renderer-unavailable`, until it restarts App.

```text
Click on the external link → did-start-navigation → will-navigate (preventDefault, remember warn) → do not submit, the page and renderer registration will be retained
reload / In-app page jump → did-start-navigation → will-navigate (release) → did-navigate → Registration invalid → New page to re-register
```

## Decision-making and follow-up work

1. Remote `http(s)` When the link is blocked: ** Silent Interception** (option A, guard unchanged). Mermaid Link Click to Change by mermaid-block Intercept and walk regular chat links. `platform.openExternal`, there are also internal work orders. The main process guards remain unstoppable.
2. Intra-deep defence on the side of the main process, with additional internal work orders, is outside the scope of this specification.

## Authentication

- Return inspection should assert protective behaviour (telemetry) URL Navigator by `preventDefault`, apply the entry navigation reservation) and do not retain a direct reusable attack on the PoC in the warehouse.
- Run-time acceptance:`packages/desktop/test/security/main-window-navigation-guard.runtime.test.mjs`. Loading in real Electron `guardWindowNavigation` and `isAppOriginMainWindowUrl`(from source code) AST (a) Extract, not copy logic) to assert that the main window and the updated status window are separately: navigation to the external address of the machine is blocked and the target server is not requested; Apply rendering portals to load normal. Run:`pnpm --filter @pixcode/desktop exec node --test test/security/main-window-navigation-guard.runtime.test.mjs` (Need to install electron binary; No network is required. The outside address is the back-to-back service. Inverse contrast: Failed to use the example after temporarily removing the guard ' s call ()`main External navigation should not change address`) indicates that the assertion makes a distinction between the presence or absence of guards.
- Guard and App Control Navigation:`packages/desktop/test/security/app-control-navigation-blocked-navigation.runtime.test.mjs`. Combining production in real Electron `guardWindowNavigation`,`windowSurface`(`electronBridge.ts`) and `createAppControlNavigationWindow`(all extracted from source code): After the external navigation has been intercepted, the navigation request continues to reach the current renderer and does not return `renderer-unavailable`; After that, repeat, request immediate return. `renderer-unavailable`. Run:`pnpm --filter @pixcode/desktop exec node --test test/security/app-control-navigation-blocked-navigation.runtime.test.mjs`
- Not included in present acceptance: complete `createBrowserWindow` connects to the updated status window, and `loadURL` Programmatic Navigator (Electron) initiated does not trigger it `will-navigate`, the caller should provide his or her own assurance that the target address is credible).
