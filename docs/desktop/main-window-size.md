# Desktop Main Window Size

## Spec

- The desktop main window is created uniformly by `createBrowserWindow` in `packages/desktop/src/main/desktopWindowChrome.ts`.
- On first launch or without valid historical state, the default window size remains `1200x800`.
- After the user resizes the main window, the desktop saves the most recent non-maximized window width and height when the short debounce ends; after a full quit and restart, it restores the most recently persisted size.
- Maximized state is saved separately from ordinary window size: after exiting maximized, the next launch first creates the window at the most recent ordinary size, then restores maximized, avoiding the maximized screen size polluting the ordinary window size.
- Restored sizes must be finite positive integers and converge to the current primary display's available work area; missing, corrupted, or below-minimum historical values fall back to the default size. After display, resolution, or scale changes, a main window exceeding the current work area must not be created.
- Users can drag to adjust window width, and height must not go below `640px`, avoiding 1280x720 desktop environments where available height below 768px makes the window unresizable, while keeping basic usable space for the main work area, top bar, and bottom input area.
- Minimum width stays `480px` for narrower desktop windows; mobile Web does not reuse Electron `BrowserWindow` constraints.
- Window size state is an app-global desktop setting, not isolated by workspace, remote session, or window ID; Web, mobile `/remote`, auxiliary windows, and task recovery state neither read nor write this field.

## Implementation

- Constrain the desktop main window resize floor through the Electron `BrowserWindow` constructor parameter `minHeight: 640`.
- At main-process startup, read and validate `desktopWindowSize` from `setting.json`; after window creation, listen to resize/maximize/unmaximize events and asynchronously write stable state back through the settings service; continuous resizes use a short debounce, and maximized-state changes refresh immediately. Window close only cancels a not-yet-fired resize debounce and starts no new size write; the app's full-quit phase likewise creates no new size writes, avoiding leftover async tasks still holding `setting.json.lock` after the quit barrier completes. If the user quits immediately before the resize debounce completes, discarding the last unpersisted size is allowed.
- This constraint acts only on the desktop main window and does not affect Web, mobile `/remote`, or non-resizable auxiliary dialogs.

## Impact Brief

| Field            | Value                                                                          |
| ---------------- | ------------------------------------------------------------------------------ |
| Developer intent | Restore the user's last adjusted main window size after a full PixCode restart |
| Capability       | Desktop main window size persistence                                           |
| Change layer     | persistence / recovery                                                         |
| Operating mode   | planning                                                                       |
| Primary seeds    | `createWindow`, `createBrowserWindow`, `AppSettings`, `createSettingService`   |
| Out of scope     | Window position, per-window independent sizes, auxiliary windows, Web/mobile   |

| User scenario                  | UI entry                                              | Display owner            | Commit action                                    | Authority/persistence                            | Mode boundary                                                 |
| ------------------------------ | ----------------------------------------------------- | ------------------------ | ------------------------------------------------ | ------------------------------------------------ | ------------------------------------------------------------- |
| Restart the app after resizing | Electron main window edges / system maximize controls | Electron `BrowserWindow` | Update settings after resize/maximize/unmaximize | App-global field in `~/.pixcode/v2/setting.json` | Packaged/dev Desktop main only; Web/mobile do not participate |

### Must-preserve invariants

- Restoring size must not lengthen the Local Host, renderer, or workspace recovery critical path; settings read failure continues with `1200x800`.
- Windows maximized chrome notifications remain owned by the existing maximize/unmaximize listeners; size persistence does not change the renderer protocol.
- Desktop continuous and mobile replayable paths, workspace identity, and task/session snapshots are unaffected.
- All file IO continues through the async settings service; no synchronous file APIs are used in Electron resize callbacks.

## Accepted Cases

| Case           | Setup                                                        | Action                                       | Assertion                                                         |
| -------------- | ------------------------------------------------------------ | -------------------------------------------- | ----------------------------------------------------------------- |
| WINDOW-SIZE-01 | No historical size                                           | Create the main window                       | Uses `1200x800`                                                   |
| WINDOW-SIZE-02 | Valid historical ordinary size                               | Restart and create the main window           | Constructor parameters restore historical width/height            |
| WINDOW-SIZE-03 | Historical size exceeds the current primary screen work area | Restart and create the main window           | Width/height converge to the work area, not below window minimums |
| WINDOW-SIZE-04 | Ordinary size then maximized exit                            | Restart and create the main window           | Creates at ordinary size, then calls maximize                     |
| WINDOW-SIZE-05 | resize/maximize/unmaximize                                   | Wait for the persistence callback            | Saves non-maximized width/height and independent maximized state  |
| WINDOW-SIZE-06 | Main window created                                          | Trigger window close or app quit preparation | Starts no new window-size settings write                          |
