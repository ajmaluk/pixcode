import { getDatabaseStartupPortPayload } from "./databaseStartupRelay.js";
import { randomUUID } from "node:crypto";
import { release as readPlatformRelease } from "node:os";
import { app, BrowserWindow, Menu, MessageChannelMain, nativeImage } from "electron";
import type { UtilityProcess as ElectronUtilityProcess } from "electron";
import { HostMessageTypes, InternalChannels, PlatformChannels, type Locale } from "@pixcode/shared";
import { scheduleArmsBrowserPerfLoadNudge } from "./armsBrowserPerfLoadNudge.js";
import { createBrowserWindow } from "./desktopWindowChrome.js";
import type { HostInitMessage, WindowBootstrapOptions } from "./desktopHostProcess.js";
import type { StartupWorkspaceWarmupTarget } from "./startupWorkspace.js";
import type { RemoteAssetDirs } from "./desktopRuntimeEnv.js";
import { handleDarwinWindowCloseRequest } from "./desktopDarwinCloseBehavior.js";
import { supportsNativeWindowsRoundedCorners } from "./desktopWindowChromeState.js";
import {
  createWindowsTaskbarOverlayApplier,
  maxWindowUnreadCounts,
  parseWindowUnreadCount,
  renderTaskbarStatusDotPixels,
  syncUnreadBadgeForPlatform,
} from "./unreadBadge.js";
import { attachDesktopWindowSizePersistence, type DesktopWindowSize } from "./desktopWindowSize.js";
import {
  registerMainApplicationWindow,
  unregisterMainApplicationWindow,
} from "./resourceManagerWindow.js";

const DEFAULT_RUNTIME_PROCESS_ENV_WAIT_TIMEOUT_MS = 4_500;

export function createWindow(options: {
  iconPath: string;
  preloadPath: string;
  logger: { info: (...args: unknown[]) => void; warn: (...args: unknown[]) => void };
  forceQuitRef: { current: boolean };
  handleBeforeClose?: (win: BrowserWindow, label: string) => boolean;
  windowHostProcessMap: Map<number, ElectronUtilityProcess>;
  spawnHostProcess: (
    win: BrowserWindow,
    label: string,
    // Main uniformly injects pixcodeBuiltinProviderConfigFilePath in the packaging layer (only Main knows the Electron installation layout),
    // The window lifecycle is only responsible for assembling the remaining InitLocal fields.
    initMessage: Omit<HostInitMessage, "pixcodeBuiltinProviderConfigFilePath">,
  ) => ElectronUtilityProcess;
  disposeHostProcess: (
    child: ElectronUtilityProcess,
    label: string,
    forceKillDelayMs?: number,
  ) => void;
  syncAutoUpdaterStateToWindow: (win: BrowserWindow) => void;
  syncReadyUpdateToWindow: (win: BrowserWindow) => void;
  syncPostUpdateReleaseNotesToWindow: (win: BrowserWindow) => void;
  webRemoteControlManager: { disposeWindow(windowId: number): Promise<void> };
  disposeRemoteWorkspaceSessionsForWindow: (windowId: number, reason: string) => void;
  reattachRemoteWorkspaceSessionsForWindow: (win: BrowserWindow, reason: string) => void;
  bootstrap?: WindowBootstrapOptions;
  agentWarmupTargets?: readonly StartupWorkspaceWarmupTarget[];
  agentSpawnFallbackCwd: string;
  deviceMid: string;
  remoteAssets?: RemoteAssetDirs;
  initialDesktopZoomLevel?: number;
  initialWindowSize?: DesktopWindowSize;
  currentApplicationLocale?: () => Locale;
  /** Agent reply language held by Main (null means not set); issued with InitLocal when spawning. Required: Missing a connection will cause Cold Recovery to send a clear announcement by mistake. */
  currentReplyLanguage: () => string | null;
  persistWindowSize?: (state: DesktopWindowSize) => Promise<void>;
  /** Main module initialization period has started asynchronous environment collection; usually completed before renderer dom-ready. */
  runtimeProcessEnvPatchPromise?: Promise<Record<string, string>>;
  /** A complete downgrade patch that can be calculated without executing the shell; the Local Host still needs to be injected when warm-up fails/times out. */
  runtimeProcessEnvFallbackPatch: Record<string, string>;
  /** Only for starting access control and testing injection; after this time, you must fail-open to create a Local Host. */
  runtimeProcessEnvWaitTimeoutMs?: number;
  /**
   * Bounded grayscale decision gate before the first Local Host is created.
   *
   * By default (undefined), await is not triggered at all, and the dom-ready handler is executed synchronously - ensuring that the existing caller
   * Zero regression with testing. Desktop main injection only: wait for a rollout ruling before spawnLocalHost,
   * Prevent cold start snapshot { enabled:false } from being overwritten by the asynchronous success result after being baked into the first Host env.
   */
  awaitFirstHostSpawnDecision?: () => Promise<void>;
  /** Local Host map insertion completed; presentation facts can now be replayed safely. */
  onHostProcessReady?: (windowKey: number) => void;
  resolveBrowserViewOwner?: Parameters<typeof createBrowserWindow>[0]["resolveBrowserViewOwner"];
}) {
  const win = createBrowserWindow({
    iconPath: options.iconPath,
    preloadPath: options.preloadPath,
    bootstrap: {
      restoreSession: options.bootstrap?.restoreSession ?? true,
      supportsSettings: options.bootstrap?.supportsSettings ?? true,
      initialWorkspacePath: options.bootstrap?.initialWorkspacePath,
      initialWorkspacePurpose: options.bootstrap?.initialWorkspacePurpose,
      unavailableWorkspacePath: options.bootstrap?.unavailableWorkspacePath,
    },
    logger: options.logger,
    deviceMid: options.deviceMid,
    initialDesktopZoomLevel: options.initialDesktopZoomLevel,
    initialWindowSize: options.initialWindowSize,
    currentApplicationLocale: options.currentApplicationLocale,
    resolveBrowserViewOwner: options.resolveBrowserViewOwner,
  });
  const label = `local-${win.webContents.id}`;

  if (options.persistWindowSize) {
    attachDesktopWindowSizePersistence(win, options.persistWindowSize, (error) => {
      options.logger.warn("[desktop-window] failed to persist main window size", error);
    });
  }

  if (process.platform === "darwin") {
    win.on("close", (event) => {
      if (
        handleDarwinWindowCloseRequest({
          win,
          forceQuit: options.forceQuitRef.current,
          label,
          logger: options.logger,
        })
      ) {
        event.preventDefault();
      }
    });
  } else if (options.handleBeforeClose) {
    win.on("close", (event) => {
      if (options.handleBeforeClose?.(win, label)) {
        event.preventDefault();
      }
    });
  }

  const wcId = win.webContents.id;
  const browserWindowId = win.id;
  // Accordingly, resource telemetry assigns the main window renderer to renderer_main; the auxiliary window and DevTools belong to chromium_other.
  registerMainApplicationWindow(wcId);
  let domReadyGeneration = 0;
  let cancelRuntimeProcessEnvWait: (() => void) | null = null;
  scheduleArmsBrowserPerfLoadNudge(win.webContents);
  win.webContents.on("dom-ready", async () => {
    cancelRuntimeProcessEnvWait?.();
    cancelRuntimeProcessEnvWait = null;
    const currentDomReadyGeneration = ++domReadyGeneration;
    options.logger.info(`[createWindow] dom-ready fired (${label})`);

    if (process.platform === "win32" && !win.isDestroyed()) {
      win.show();
      win.focus();
    }

    const oldChild = options.windowHostProcessMap.get(wcId);
    // renderer refresh (reload)
    // I once unconditionally killed the old host process and rebuilt it - the host and the CLI agent died together, and the running sessions disappeared directly.
    // This is the root cause of "session identity is volatile". The life cycle of host/CLI belongs to the window rather than
    // Renderer loading cycle: reload only needs to add a new RPC MessagePort to the surviving host.
    // (Reusing the AttachServicePort channel of web remote control), the renderer can resume projection by re-subscribing.
    // The ChannelServer of the old port will recycle itself when the renderer context is destroyed and triggers close.
    if (oldChild && oldChild.pid !== undefined) {
      try {
        const startupPayload = getDatabaseStartupPortPayload(oldChild);
        if (!startupPayload) throw new Error("Previous Host startup binding is unavailable");
        const { port1, port2 } = new MessageChannelMain();
        oldChild.postMessage(
          {
            type: HostMessageTypes.AttachServicePort,
            requestId: randomUUID(),
            attachmentId: randomUUID(),
            clientMode: "desktop-continuous",
            scope: { kind: "local" },
          },
          [port2],
        );
        win.webContents.postMessage(InternalChannels.ServicePort, startupPayload, [port1]);
        options.logger.info(
          `[createWindow] renderer reloaded, reattached to existing host (${label}), pid=${oldChild.pid}`,
        );
        options.syncAutoUpdaterStateToWindow(win);
        options.syncReadyUpdateToWindow(win);
        options.syncPostUpdateReleaseNotesToWindow(win);
        options.reattachRemoteWorkspaceSessionsForWindow(win, `${label}:renderer-reload`);
        return;
      } catch (error) {
        options.logger.warn(
          `[createWindow] reattach to existing host failed (${label}), falling back to respawn:`,
          error,
        );
      }
    }
    if (oldChild) {
      options.logger.info(
        `[createWindow] killing previous host process for (${label}), pid=${oldChild.pid ?? "unknown"}`,
      );
      options.disposeHostProcess(oldChild, `${label}:reload`, 150);
    }

    // Bounded grayscale decision gate before the first Local Host is created. Use `if` guards instead of `await cb?.()` -
    // By default, cb does not trigger any await, and the async handler is run synchronously, ensuring zero regression of existing callers and tests.
    // Only wait on the path that requires spawning a new Host (reattach early return path has been returned above and is not triggered).
    if (options.awaitFirstHostSpawnDecision) {
      await options.awaitFirstHostSpawnDecision();
    }

    const spawnLocalHost = (runtimeProcessEnvPatch: Record<string, string>) => {
      if (currentDomReadyGeneration !== domReadyGeneration || win.isDestroyed()) {
        return;
      }
      const primaryWarmupTarget = options.agentWarmupTargets?.[0];
      const child = options.spawnHostProcess(win, label, {
        type: HostMessageTypes.InitLocal,
        deviceMid: options.deviceMid,
        workspacePath: primaryWarmupTarget?.workspacePath,
        workspaceIdentity: primaryWarmupTarget?.workspaceIdentity,
        ...(options.agentWarmupTargets && options.agentWarmupTargets.length > 0
          ? { agentWarmupTargets: [...options.agentWarmupTargets] }
          : {}),
        runtimeProcessEnvPatch,
        // The same window will index all restored workspaces in the background, not just the active workspace at startup.
        // The fallback must follow the local Host life cycle. Otherwise, after the non-active historical directory is deleted, it will be spawned repeatedly with the invalid cwd.
        agentSpawnFallbackCwd: options.agentSpawnFallbackCwd,
        remoteAssets: options.remoteAssets,
        // The X-Client-Language of the Host is based on the real-time interface language of the Main; it arrives in sequence on the same port as the subsequent change messages.
        ...(options.currentApplicationLocale ? { locale: options.currentApplicationLocale() } : {}),
        // The reply language is the same: InitLocal creates the service and spawn CLI before Host, and the CLI will not read "not loaded yet".
        replyLanguage: options.currentReplyLanguage(),
      });
      options.windowHostProcessMap.set(wcId, child);
      options.onHostProcessReady?.(wcId);
      options.syncAutoUpdaterStateToWindow(win);
      options.syncReadyUpdateToWindow(win);
      options.syncPostUpdateReleaseNotesToWindow(win);
      options.reattachRemoteWorkspaceSessionsForWindow(win, `${label}:renderer-ready`);
    };

    if (!options.runtimeProcessEnvPatchPromise) {
      spawnLocalHost(options.runtimeProcessEnvFallbackPatch);
      return;
    }
    let settled = false;
    const waitTimeoutMs =
      options.runtimeProcessEnvWaitTimeoutMs ?? DEFAULT_RUNTIME_PROCESS_ENV_WAIT_TIMEOUT_MS;
    let timeout: ReturnType<typeof setTimeout> | null = null;
    const cancelWait = () => {
      if (settled) {
        return;
      }
      settled = true;
      if (timeout) {
        clearTimeout(timeout);
      }
    };
    const completeWait = (runtimeProcessEnvPatch: Record<string, string>) => {
      if (settled) {
        return;
      }
      settled = true;
      if (timeout) {
        clearTimeout(timeout);
      }
      if (cancelRuntimeProcessEnvWait === cancelWait) {
        cancelRuntimeProcessEnvWait = null;
      }
      spawnLocalHost(runtimeProcessEnvPatch);
    };
    cancelRuntimeProcessEnvWait = cancelWait;
    timeout = setTimeout(() => {
      options.logger.warn(
        `[createWindow] runtime env prewarm exceeded ${waitTimeoutMs}ms after dom-ready (${label}), using shell-free fallback`,
      );
      completeWait(options.runtimeProcessEnvFallbackPatch);
    }, waitTimeoutMs);
    void options.runtimeProcessEnvPatchPromise.then(completeWait, (error) => {
      options.logger.warn(
        `[createWindow] runtime env prewarm failed (${label}), using shell-free fallback:`,
        error,
      );
      // The old rejection branch passes undefined, and the Host then executes the same login shell synchronously.
      // It may turn the white screen of Main into Host and freeze. The Main path always passes in the precomputed fallback patch.
      completeWait(options.runtimeProcessEnvFallbackPatch);
    });
  });

  win.on("closed", () => {
    unregisterMainApplicationWindow(wcId);
    cancelRuntimeProcessEnvWait?.();
    cancelRuntimeProcessEnvWait = null;
    options.logger.info(`[createWindow] window closed, killing host process (${label})`);
    const child = options.windowHostProcessMap.get(wcId);
    if (child) {
      options.disposeHostProcess(child, `${label}:window-closed`);
      options.windowHostProcessMap.delete(wcId);
    }
    void options.webRemoteControlManager.disposeWindow(browserWindowId);
    options.disposeRemoteWorkspaceSessionsForWindow(wcId, `${label}:window-closed`);
  });

  return win;
}

export function showCurrentWindowFromDock(primaryWindowCoordinator: {
  ensurePrimaryWindow(reason: string): Promise<void>;
}) {
  if (process.platform === "darwin") {
    app.show();
  }

  void primaryWindowCoordinator.ensurePrimaryWindow("dock-show-current-window");
}

export function focusWorkspaceInExistingWindow(
  path: string,
  windowWorkspaceMap: Map<number, Set<string>>,
  options?: { skipWindowId?: number },
): { activated: boolean; winId?: number } {
  for (const [winId, pathSet] of windowWorkspaceMap) {
    if (options?.skipWindowId === winId) {
      continue;
    }
    if (!pathSet.has(path)) {
      continue;
    }

    const existingWin = BrowserWindow.fromId(winId);
    if (existingWin && !existingWin.isDestroyed()) {
      if (existingWin.isMinimized()) {
        existingWin.restore();
      }
      existingWin.focus();
      existingWin.webContents.send(PlatformChannels.FocusTab, path);
      return { activated: true, winId };
    }

    windowWorkspaceMap.delete(winId);
  }

  return { activated: false };
}

// Electron side assembly of Windows taskbar overlay: pixel rendering in unreadBadge.ts (pure logic, single testable),
// This is only responsible for the BrowserWindow enumeration and nativeImage construction. spec see docs/desktop/windows-taskbar-unread-badge.md
const windowsTaskbarOverlayLayout = supportsNativeWindowsRoundedCorners(
  process.platform,
  readPlatformRelease(),
)
  ? "windows-11"
  : "windows-10";

const applyWindowsTaskbarOverlay = createWindowsTaskbarOverlayApplier({
  getAllWindows: () => BrowserWindow.getAllWindows(),
  // Windows fixedly displays overlay as 16×16. If you directly transfer a hard-edged 32px circle and then let Shell scale it, it will become blurry.
  // Edges like notches; native 1x(16px) + 2x(32px) solid red anti-aliased representation available here.
  // label is only used for accessible descriptions, screen readers still report the specific quantity.
  createBadgeImage: () => {
    const image = nativeImage.createEmpty();
    image.addRepresentation({
      scaleFactor: 1,
      width: 16,
      height: 16,
      buffer: Buffer.from(renderTaskbarStatusDotPixels(1, windowsTaskbarOverlayLayout)),
    });
    image.addRepresentation({
      scaleFactor: 2,
      width: 32,
      height: 32,
      buffer: Buffer.from(renderTaskbarStatusDotPixels(2, windowsTaskbarOverlayLayout)),
    });
    return image;
  },
});

export function syncApplicationUnreadBadge(windowUnreadCountMap: Map<number, number>) {
  const totalUnreadCount = maxWindowUnreadCounts(windowUnreadCountMap);
  syncUnreadBadgeForPlatform({
    platform: process.platform,
    totalUnreadCount,
    setBadgeCount: (count) => {
      app.setBadgeCount(count);
    },
    applyOverlay: applyWindowsTaskbarOverlay,
  });
}

export function handleWindowUnreadCountSync(
  win: BrowserWindow | null,
  payload: unknown,
  windowUnreadCountMap: Map<number, number>,
  logger: { warn: (...args: unknown[]) => void },
) {
  const unreadCount = parseWindowUnreadCount(payload);
  if (unreadCount == null) {
    logger.warn("[sync-window-unread-count] invalid payload:", payload);
    return false;
  }

  if (!win) {
    return false;
  }

  if (unreadCount === 0) {
    windowUnreadCountMap.delete(win.id);
  } else {
    windowUnreadCountMap.set(win.id, unreadCount);
  }
  syncApplicationUnreadBadge(windowUnreadCountMap);
  return true;
}

export function configureDockMenu(getLabel: () => string, onShowCurrentWindow: () => void) {
  if (process.platform !== "darwin" || app.dock == null) {
    return;
  }

  const dockMenu = Menu.buildFromTemplate([
    {
      label: getLabel(),
      click: onShowCurrentWindow,
    },
  ]);

  app.dock.setMenu(dockMenu);
}

export function handleDesktopWindowCloseRequest(options: {
  platform: NodeJS.Platform;
  forceQuit: boolean;
  explicitQuitRequested?: boolean;
  closeToTray?: boolean;
  /**
   * Linux close-to-tray ability (spec: docs/desktop/linux-close-to-tray.md).
   * Desktop trays without StatusNotifierWatcher such as GNOME do not render and do not report errors. The ability must be explicitly confirmed before hiding;
   * If the value is empty, press "Unavailable" for safe default, and take the confirmation exit path to avoid losing contact after the window is hidden.
   */
  closeToTraySupported?: boolean;
  isLastWindow: boolean;
  label: string;
  logger: { info: (...args: unknown[]) => void };
  shouldConfirmQuit?: boolean;
  confirmQuit: () => boolean;
  /**
   * Confirmation when only closing the window (without exiting the application): Return to the user's choice when the window's Host has something that cannot be restored after closing.
   * If there is no such thing, return true directly (docs/git/worktree.md §3.9). The default is that no confirmation is required.
   */
  confirmWindowClose?: () => boolean;
  requestQuit: () => void;
  hideWindow?: () => void;
}) {
  // CR fix: win32 cannot short-circuit discard closeToTraySupported - it hosts resolveCloseToTraySupported
  // Merge verdict (Windows=tray instance created successfully). When the tray creation fails, the hidden window loses contact with the spec
  // "Both the window-closing branch and the setting page capability query read the same merged result" are consistent.
  const canHideToTray =
    (options.platform === "win32" || options.platform === "linux") &&
    options.closeToTraySupported === true;
  if (
    canHideToTray &&
    options.closeToTray &&
    !options.forceQuit &&
    !options.explicitQuitRequested
  ) {
    options.logger.info(`[createWindow] window close hidden to tray (${options.label})`);
    options.hideWindow?.();
    return true;
  }

  if (options.forceQuit) return false;
  if (options.platform === "darwin" || !options.isLastWindow) {
    // Closing the window will end the host of the window; ongoing events in the host that cannot be restored require user confirmation.
    if (options.confirmWindowClose && !options.confirmWindowClose()) {
      options.logger.info(`[createWindow] window close canceled by user (${options.label})`);
      return true;
    }
    return false;
  }

  if (options.shouldConfirmQuit === false) {
    options.logger.info(
      `[createWindow] last window close skipped confirmation, quitting app (${options.label})`,
    );
    options.requestQuit();
    return true;
  }

  if (!options.confirmQuit()) {
    options.logger.info(`[createWindow] last window close canceled by user (${options.label})`);
    return true;
  }

  options.logger.info(
    `[createWindow] last window close confirmed, quitting app (${options.label})`,
  );
  options.requestQuit();
  return true;
}
