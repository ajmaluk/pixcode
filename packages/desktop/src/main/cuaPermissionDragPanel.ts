/**
 * Life cycle management of CUA permission drag-and-drop floating windows.
 *
 * This window has four non-negotiable properties, all derived from actual measurements:
 *
 * 1. **Cannot activate the app to which it belongs** (`type: "panel"` + `focusable: false`, both are indispensable). it floats
 *    Above "System Settings", users have to drag between it and the settings page. When only focusable is set, clicking will still activate PixCode.app.
 *    The focus jumps to the main window and the boot process is interrupted on the spot - see the comments of `createRealCuaPermissionPanelWindow` for details.
 * 2. **Must override system settings** (`alwaysOnTop(true, "screen-saver")`). Normal `floating` level in settings page
 *    It will be covered when activated.
 * 3. **Stop tracking the position after dragging and landing** (`freezePosition()`). The system settings will then pop up a modal prompt, and continuing to track will cause
 *    The floating window chases the tooltip and gets pushed underneath it.
 * 4. **Every final state must be destroyed**. The PiP panel used to be stuck in thin air due to the lack of clear start and stop boundaries; here show/hide/destroy
 *    The three states are clear, destroy is idempotent and will stop the positioning data source.
 *
 * The real BrowserWindow is injected through `createWindow`, so that the life cycle and positioning logic can be separated from Electron single testing.
 */

import type { CuaPermissionKind, Locale } from "@pixcode/shared";
import { resolvePanelBounds, type PanelSize, type Rect } from "./cuaPermissionPanelPositioner.js";

/** The minimum window capability required for floating windows to facilitate test stand-in implementation. */
export interface CuaPermissionPanelWindow {
  onceReadyToShow(callback: () => void): void;
  setBounds(bounds: Rect): void;
  showInactive(): void;
  hide(): void;
  destroy(): void;
  isDestroyed(): boolean;
  send(channel: string, payload: unknown): void;
}

export interface CreateCuaPermissionDragPanelOptions {
  createWindow: (initialBounds: Rect) => CuaPermissionPanelWindow;
  getDisplayWorkArea: () => Rect;
  /** System settings window bounds data source; fail-open to the bottom of the screen when missing or throwing an error. */
  getSettingsBounds?: () => Rect | null;
  /** Release the above data source (usually kill the resident child process). */
  stopSettingsBounds?: () => void;
  /** The application icon (data URL) displayed by the floating window tile. By default, the page falls back to the built-in placeholder graphics. */
  getIconDataUrl?: () => string | null;
  /** PixCode current interface language. Each show is re-read, preventing the floating window from guessing the system language by itself. */
  getLocale: () => Locale;
  logger: {
    info: (...args: unknown[]) => void;
    warn: (...args: unknown[]) => void;
  };
  panelSize?: PanelSize;
  repositionIntervalMs?: number;
}

export interface CuaPermissionDragPanel {
  show(permission: CuaPermissionKind): void;
  /**
   * Stop position tracking but keep the window visible and draggable.
   *
   * After dragging and landing, the system settings will pop up a modal prompt ("...may not be able to record..."), and continuing to track will cause a floating window.
   * Run after the prompt box and tuck yourself under it. After dragging once, the position should be fixed - at this time, the user's attention is already on the system settings.
   * Moving the floating window will only interfere. Tracing will be automatically resumed during the next permission phase `show()`.
   */
  freezePosition(): void;
  hide(): void;
  destroy(): void;
}

export const CUA_PERMISSION_PANEL_STATE_CHANNEL = "pixcode:cua-permission-panel-state";

const DEFAULT_PANEL_SIZE: PanelSize = { width: 560, height: 124 };
// Use a 0.15 second tracking interval to balance position synchronization overhead with panel responsiveness when setting page drags.
const DEFAULT_REPOSITION_INTERVAL_MS = 150;

export function createCuaPermissionDragPanel(
  options: CreateCuaPermissionDragPanelOptions,
): CuaPermissionDragPanel {
  const panelSize = options.panelSize ?? DEFAULT_PANEL_SIZE;
  const intervalMs = options.repositionIntervalMs ?? DEFAULT_REPOSITION_INTERVAL_MS;

  let window: CuaPermissionPanelWindow | null = null;
  let timer: NodeJS.Timeout | null = null;
  let lastBounds: Rect | null = null;
  let destroyed = false;

  function readSettingsBounds(): Rect | null {
    if (!options.getSettingsBounds) return null;
    try {
      return options.getSettingsBounds();
    } catch (error) {
      // fail-open: Adsorption only enhances the look and feel. Problems with the data source must not cause the authorization guide to fail.
      options.logger.warn(
        "[cua-permission-panel] settings bounds source failed; falling back to screen bottom",
        error instanceof Error ? error.message : String(error),
      );
      return null;
    }
  }

  function sameRect(a: Rect | null, b: Rect): boolean {
    return a !== null && a.x === b.x && a.y === b.y && a.width === b.width && a.height === b.height;
  }

  function reposition(): void {
    if (!window || window.isDestroyed()) return;
    const bounds = resolvePanelBounds({
      settings: readSettingsBounds(),
      display: options.getDisplayWorkArea(),
      panel: panelSize,
    });
    // SetBounds every tick will cause visible jitter, moving only when the target rectangle actually changes.
    if (sameRect(lastBounds, bounds)) return;
    lastBounds = bounds;
    window.setBounds(bounds);
  }

  function startTracking(): void {
    if (timer) return;
    timer = setInterval(reposition, intervalMs);
    // Location tracking should never prevent a process from exiting.
    timer.unref?.();
  }

  function stopTracking(): void {
    if (!timer) return;
    clearInterval(timer);
    timer = null;
  }

  return {
    show(permission: CuaPermissionKind): void {
      if (destroyed) destroyed = false;
      const initialBounds = resolvePanelBounds({
        settings: readSettingsBounds(),
        display: options.getDisplayWorkArea(),
        panel: panelSize,
      });
      lastBounds = initialBounds;

      if (!window || window.isDestroyed()) {
        window = options.createWindow(initialBounds);
        window.onceReadyToShow(() => {
          if (!window || window.isDestroyed()) return;
          window.setBounds(lastBounds ?? initialBounds);
          // The floating window is an independent static renderer, not in the main React Intl tree; if the locale is not passed
          // English PixCode will also display hardcoded Chinese. Send the current locale first and then display it to avoid Chinese fallback splash screen.
          window.send(CUA_PERMISSION_PANEL_STATE_CHANNEL, {
            permission,
            locale: options.getLocale(),
            iconDataUrl: options.getIconDataUrl?.() ?? null,
          });
          window.showInactive();
          startTracking();
        });
        return;
      }

      window.setBounds(initialBounds);
      window.send(CUA_PERMISSION_PANEL_STATE_CHANNEL, {
        permission,
        locale: options.getLocale(),
        iconDataUrl: options.getIconDataUrl?.() ?? null,
      });
      window.showInactive();
      startTracking();
    },

    hide(): void {
      stopTracking();
      if (window && !window.isDestroyed()) window.hide();
    },

    freezePosition(): void {
      stopTracking();
    },

    destroy(): void {
      if (destroyed) return;
      destroyed = true;
      stopTracking();
      if (window && !window.isDestroyed()) window.destroy();
      window = null;
      lastBounds = null;
      options.stopSettingsBounds?.();
    },
  };
}

/**
 * A real window factory for production. The attribute combination is the smallest available set measured in practice, and there are reasons for each one:
 *   frame:false + transparent —— rounded corner floating layer look and feel
 *   type:"panel" —— NSPanel + NSWindowStyleMaskNonactivatingPanel:
 *                                 Click this window **Do not activate the app**
 *   focusable:false - the window itself does not receive focus
 *   skipTaskbar:true - do not enter the Dock/task switching
 *   show:false + showInactive - show but not active
 *   alwaysOnTop("screen-saver")—— Press the system settings window; floating levels will be covered
 *
 * `type` and `focusable` must exist at the same time. This is a pitfall: the first version only set focusable:false, after clicking the floating window
 * Focus jumps to the main PixCode window. Three-party comparison and actual measurement conclusion——
 *   focusable:false alone → the app is still activated, the focus falls on the next focusable window (main window) of the same app
 *   type:panel alone (focusable defaults to true) → panel takes focus and activates the app, but the system settings are still kicked away
 *   Both → Zero focus events after click, system settings remain in the foreground ✓
 * In other words, focusable controls "the window does not take focus", and type:panel controls "the app is not activated". If either half is missing, it will fail.
 */
export function createRealCuaPermissionPanelWindow(deps: {
  BrowserWindow: typeof import("electron").BrowserWindow;
  app: Pick<typeof import("electron").app, "isPackaged">;
  preloadPath: string;
  rendererDir: string;
  rendererDevUrl?: string | undefined;
}): (initialBounds: Rect) => CuaPermissionPanelWindow {
  return (initialBounds: Rect) => {
    const win = new deps.BrowserWindow({
      ...initialBounds,
      // macOS: NSPanel with NSWindowStyleMaskNonactivatingPanel - see comments above,
      // This is a necessary condition for "clicking the floating window will not kick the system settings to the background".
      type: "panel",
      frame: false,
      transparent: true,
      hasShadow: true,
      resizable: false,
      movable: false,
      minimizable: false,
      maximizable: false,
      fullscreenable: false,
      focusable: false,
      skipTaskbar: true,
      show: false,
      webPreferences: {
        preload: deps.preloadPath,
        contextIsolation: true,
        nodeIntegration: false,
      },
    });

    // Consistent with the main window: Production packages always load rendering resources from signed packages.
    if (!deps.app.isPackaged && deps.rendererDevUrl) {
      void win.loadURL(`${deps.rendererDevUrl}/cua-permission-panel.html`);
    } else {
      void win.loadFile(`${deps.rendererDir}/cua-permission-panel.html`);
    }

    return {
      onceReadyToShow(callback: () => void) {
        win.once("ready-to-show", callback);
      },
      setBounds(bounds: Rect) {
        win.setBounds(bounds);
      },
      showInactive() {
        win.showInactive();
        win.setAlwaysOnTop(true, "screen-saver");
        win.setVisibleOnAllWorkspaces(true, { visibleOnFullScreen: true });
      },
      hide() {
        win.hide();
      },
      destroy() {
        win.destroy();
      },
      isDestroyed: () => win.isDestroyed(),
      send(channel: string, payload: unknown) {
        if (!win.isDestroyed()) win.webContents.send(channel, payload);
      },
    };
  };
}
