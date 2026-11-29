/**
 * CUA permissions drag and drop the preload of the floating window.
 *
 * Only expose the three things that this floating window really needs, without reusing the huge preload of the main window - the floating window is a floating window above the system settings
 * The unfocused window, the smaller the attack surface, the better.
 *
 * `startDrag` must be send rather than invoke: Electron requires native drag to be initiated synchronously in the dragstart event link.
 * The Promise round trip of invoke will miss the drag gesture window of the OS, which behaves like "press and drag but nothing is dragged out".
 */
import { contextBridge, ipcRenderer } from "electron";
import { PlatformChannels, type CuaPermissionKind, type Locale } from "@pixcode/shared";

const CUA_PERMISSION_PANEL_STATE_CHANNEL = "pixcode:cua-permission-panel-state";

interface CuaPermissionPanelState {
  permission: CuaPermissionKind;
  /** The current interface language of PixCode maintained by the main process; the floating window cannot read the system language or localStorage. */
  locale: Locale;
  /** The real PixCode icon (data URL); if it cannot be read, it is null, and the page retains the placeholder graphic. */
  iconDataUrl: string | null;
}

contextBridge.exposeInMainWorld("cuaPermissionPanel", {
  /** Warm up the verified Helper path + fingerprint when mounting, so that subsequent dragstart can synchronize startDrag. */
  prepareDrag: () => ipcRenderer.invoke(PlatformChannels.PrepareCuaHelperPermissionDrag),
  /** Synchronously initiate native file drag and drop. Must be called directly in the dragstart handler. */
  startDrag: () => ipcRenderer.send(PlatformChannels.StartCuaHelperPermissionDrag),
  /** When the drag gesture ends, the floating window can be closed. */
  notifyDragEnded: () => ipcRenderer.send(PlatformChannels.NotifyCuaHelperPermissionDragEnded),
  /** Receive the current permission stage and application icon pushed by main, used to switch copywriting and tile icons. */
  onState: (callback: (state: CuaPermissionPanelState) => void) => {
    const listener = (_event: unknown, payload: CuaPermissionPanelState) => callback(payload);
    ipcRenderer.on(CUA_PERMISSION_PANEL_STATE_CHANNEL, listener);
    return () => ipcRenderer.removeListener(CUA_PERMISSION_PANEL_STATE_CHANNEL, listener);
  },
});
