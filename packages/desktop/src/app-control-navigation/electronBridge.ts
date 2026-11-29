import type { BrowserWindow, UtilityProcess, IpcMain, WebContents } from "electron";
import { createAppControlNavigationWindow } from "#src/app-control-navigation/windowBridge.js";
import {
  APP_NAVIGATION_IPC,
  appNavigationHostMessageSchema,
  appNavigationRendererIpcSchema,
  type AppControlNavigationWindow,
  type AppNavigationSource,
} from "#src/app-control-navigation/contract.js";

const surfaces = new WeakMap<BrowserWindow, AppControlNavigationWindow>();
const registered = new WeakSet<object>();
function windowSurface(win: BrowserWindow): AppControlNavigationWindow {
  const current = surfaces.get(win);
  if (current) return current;
  const surface = createAppControlNavigationWindow({
    uiTarget: `window:${win.id}`,
    send: (message) => {
      if (win.isDestroyed() || win.webContents.isDestroyed()) throw new Error("window-closed");
      win.webContents.send(APP_NAVIGATION_IPC, message);
    },
  });
  surfaces.set(win, surface);
  // The surface and listener are only created once for the same window. reload only invalidates the renderer generation and does not replace the owner.
  const invalidate = () => surface.invalidate();
  win.webContents.on("render-process-gone", invalidate);
  // Subject to main frame navigation submission, no did-start-navigation is required: Electron’s response to navigation intercepted by will-navigate
  // (The main window navigation guard, such as clicking on the Mermaid external link) still sends did-start-navigation first, but the page is not replaced.
  // The current renderer will not be re-registered, and subsequent App control navigation will always return renderer-unavailable.
  // did-navigate is only triggered when the main frame cross-document navigation is submitted, and reload and real page replacement will still fail.
  win.webContents.on("did-navigate", invalidate);
  win.once("closed", () => {
    surface.dispose();
    surfaces.delete(win);
  });
  return surface;
}

/** IPC sender determines the window, and the payload does not accept self-reported windowId. Cell phones don’t have this Electron channel. */
export function registerAppControlNavigationIpc(
  ipcMain: Pick<IpcMain, "on">,
  fromWebContents: (contents: WebContents) => BrowserWindow | null,
): void {
  if (registered.has(ipcMain)) return;
  registered.add(ipcMain);
  ipcMain.on(APP_NAVIGATION_IPC, (event, payload: unknown) => {
    const win = fromWebContents(event.sender);
    if (!win || event.senderFrame !== event.sender.mainFrame) return;
    const parsed = appNavigationRendererIpcSchema.safeParse(payload);
    if (!parsed.success) return;
    const message = parsed.data;
    const surface = windowSurface(win);
    if (message.type === "register") surface.register(message.generation);
    else if (message.type === "unregister") surface.unregister(message.generation);
    else surface.complete(message);
  });
}

/** The trusted Host→window binding is used by default; explicit targets are only resolved from the Main current window registry. */
export function bindAppControlNavigationHost(
  win: BrowserWindow,
  host: UtilityProcess,
  findWindow: (id: number) => BrowserWindow | null = (id) => (id === win.id ? win : null),
): () => void {
  const pending = new Map<string, AppControlNavigationWindow>();
  const source: AppNavigationSource = {
    reply: (message) => {
      pending.delete(message.requestId);
      host.postMessage(message);
    },
  };
  const receive = (payload: unknown) => {
    const parsed = appNavigationHostMessageSchema.safeParse(payload);
    if (!parsed.success) return;
    const message = parsed.data;
    if (message.type === "app-navigation-cancel") {
      pending.get(message.requestId)?.cancel(source, message.requestId);
      return;
    }
    const explicit = message.uiTarget?.match(/^window:([1-9][0-9]*)$/u);
    const target = message.uiTarget ? (explicit ? findWindow(Number(explicit[1])) : null) : win;
    if (!target || target.isDestroyed()) {
      source.reply({
        type: "app-navigation-result",
        requestId: message.requestId,
        result: { status: "unavailable", reason: "ui-target-unavailable" },
      });
      return;
    }
    const surface = windowSurface(target);
    pending.set(message.requestId, surface);
    surface.open(source, message);
  };
  host.on("message", receive);
  return () => {
    host.removeListener("message", receive);
    for (const surface of new Set(pending.values())) surface.detach(source);
    pending.clear();
  };
}
