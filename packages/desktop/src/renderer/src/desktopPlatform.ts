import { recordArmsCustomEventForE2E } from "@pixcode/ui";
import {
  DesktopCommandIds,
  buildLocalMediaPreviewUrl,
  resolveLocaleFromLanguageTag,
  unwrapRemoteWorkspaceBindResult,
  type IPlatformService,
} from "@pixcode/shared";

import { desktopBrowserPlatformBridge } from "./desktopBrowserPlatformBridge.js";
import { registerAppControlNavigationHandler } from "#src/app-control-navigation/renderer.js";
import { createDesktopPluginSandboxPlatform } from "./plugin-sandbox/desktopPluginSandboxPlatform.js";

export function createDesktopPlatform(options: {
  isLocalDevelopmentRuntime: boolean;
}): IPlatformService {
  return {
    onAppControlNavigation: (handler) =>
      registerAppControlNavigationHandler(
        {
          subscribe: (listener) => window.pixcode.onAppControlNavigationMessage(listener),
          register: (generation) =>
            window.pixcode.sendAppControlNavigation({ type: "register", generation }),
          unregister: (generation) =>
            window.pixcode.sendAppControlNavigation({ type: "unregister", generation }),
          reply: (message) =>
            window.pixcode.sendAppControlNavigation({ type: "result", ...message }),
        },
        handler,
        crypto.randomUUID(),
      ),
    canSelectFilePath: true,
    canOpenLocalFiles: true,
    pluginSandbox: createDesktopPluginSandboxPlatform(),
    createLocalMediaPreviewUrl: buildLocalMediaPreviewUrl,
    isLocalDevelopmentRuntime: options.isLocalDevelopmentRuntime,
    selectDirectory: () => window.pixcode.selectDirectory(),
    selectDirectories: () => window.pixcode.selectDirectories(),
    selectFile: () => window.pixcode.selectFile(),
    selectFiles: () => window.pixcode.selectFiles?.() ?? Promise.resolve([]),
    createTempTextAttachment: (payload) => window.pixcode.createTempTextAttachment(payload),
    materializeWorkflowArtifactFile: (payload) =>
      window.pixcode.materializeWorkflowArtifactFile(payload),
    onRemoteConnectionLog: (handler) => window.pixcode.onRemoteConnectionLog(handler),
    onRemoteSessionClosed: (handler) => window.pixcode.onRemoteSessionClosed(handler),
    // Source automatic reconnection will replace the logical session; the preload bridge will forward the replacement event uniformly.
    onRemoteSessionReconnected: (handler) =>
      window.pixcode.onRemoteSessionReconnected?.(handler) ?? (() => {}),
    activateOrSetWorkspace: (path) =>
      window.pixcode.activateOrSetWorkspace?.(path) ?? Promise.resolve({ activated: false }),
    connectRemote: (remoteOptions, requestId, context) =>
      window.pixcode.connectRemote(remoteOptions, requestId, context),
    requestSourceSettingsAttachment: (sourceServerId) =>
      window.pixcode.requestSourceSettingsAttachment?.(sourceServerId) ??
      Promise.reject(new Error("Source settings attachment bridge unavailable")),
    cancelPendingRemoteConnection: (requestId) =>
      window.pixcode.cancelPendingRemoteConnection?.(requestId) ?? Promise.resolve(),
    bindRemoteWorkspaceSessionContext: async (context) => {
      if (!window.pixcode.bindRemoteWorkspaceSessionContext) {
        throw new Error("Desktop bindRemoteWorkspaceSessionContext bridge unavailable");
      }
      // preload returns structured results, and errors are restored on one side of the page to retain code/retryable.
      return unwrapRemoteWorkspaceBindResult(
        await window.pixcode.bindRemoteWorkspaceSessionContext(context),
      );
    },
    startWebRemoteControl: (context) => window.pixcode.startWebRemoteControl(context),
    stopWebRemoteControl: () => window.pixcode.stopWebRemoteControl(),
    getWebRemoteControlStatus: () => window.pixcode.getWebRemoteControlStatus(),
    getGitHubConnectionStatus: () =>
      window.pixcode.getGitHubConnectionStatus?.() ??
      Promise.resolve({ state: "error" as const, message: "GitHub connection is unavailable." }),
    connectGitHub: () =>
      window.pixcode.connectGitHub?.() ??
      Promise.resolve({ state: "error" as const, message: "GitHub connection is unavailable." }),
    disconnectGitHub: () =>
      window.pixcode.disconnectGitHub?.() ??
      Promise.resolve({ state: "error" as const, message: "GitHub connection is unavailable." }),
    onGitHubConnectionStatusChanged: (handler) =>
      window.pixcode.onGitHubConnectionStatusChanged?.(handler) ?? (() => {}),
    getGitLabConnectionStatus: () =>
      window.pixcode.getGitLabConnectionStatus?.() ??
      Promise.resolve({ state: "error" as const, message: "GitLab connection is unavailable." }),
    connectGitLab: () =>
      window.pixcode.connectGitLab?.() ??
      Promise.resolve({ state: "error" as const, message: "GitLab connection is unavailable." }),
    disconnectGitLab: () =>
      window.pixcode.disconnectGitLab?.() ??
      Promise.resolve({ state: "error" as const, message: "GitLab connection is unavailable." }),
    onGitLabConnectionStatusChanged: (handler) =>
      window.pixcode.onGitLabConnectionStatusChanged?.(handler) ?? (() => {}),
    onWebRemoteControlStatusChanged: (handler) =>
      window.pixcode.onWebRemoteControlStatusChanged?.(handler) ?? (() => {}),
    disposeRemoteSession: (sessionId) => window.pixcode.disposeRemoteSession(sessionId),
    isDockerAvailable: () => window.pixcode.isDockerAvailable(),
    listWSLDistros: () => window.pixcode.listWSLDistros(),
    listDockerContainers: () => window.pixcode.listDockerContainers(),
    listSSHConfigAliases: () => window.pixcode.listSSHConfigAliases(),
    loadMcpFromUserDirectory: (payload) => window.pixcode.loadMcpFromUserDirectory(payload),
    saveMcpToUserDirectory: (payload) => window.pixcode.saveMcpToUserDirectory(payload),
    migrateLegacyCommonMcp: (payload) => window.pixcode.migrateLegacyCommonMcp(payload),
    openExternal: (url) => window.pixcode.openExternal(url),
    openFeedback: () => window.pixcode.executeDesktopCommand(DesktopCommandIds.OpenFeedback),
    openCommunity: () => window.pixcode.executeDesktopCommand(DesktopCommandIds.OpenCommunity),
    canOpenCommunity: (locale) => window.pixcode.canOpenCommunity(locale),
    openInFileManager: (path) => window.pixcode.openInFileManager(path),
    openExternalFile: (path) => window.pixcode.openExternalFile(path),
    openCuaPermissionOnboarding: window.pixcode.openCuaPermissionOnboarding
      ? (permissionOptions) =>
          window.pixcode.openCuaPermissionOnboarding?.(permissionOptions) ??
          Promise.resolve({ success: false, error: "not_supported" })
      : undefined,
    prepareCuaHelperPermissionDrag: window.pixcode.prepareCuaHelperPermissionDrag
      ? () =>
          window.pixcode.prepareCuaHelperPermissionDrag?.() ??
          Promise.resolve({ success: false, error: "not_supported" })
      : undefined,
    startCuaHelperPermissionDrag: window.pixcode.startCuaHelperPermissionDrag
      ? () => window.pixcode.startCuaHelperPermissionDrag?.()
      : undefined,
    notifyWebRemoteControlAuthStateChanged: (change) =>
      window.pixcode.notifyWebRemoteControlAuthStateChanged(change),
    registerOAuthState: (payload) => window.pixcode.registerOAuthState(payload),
    onOAuthCallback: (callback) => window.pixcode.onOAuthCallback(callback),
    onPaymentCallback: (callback) => window.pixcode.onPaymentCallback(callback),
    onShareImport: (callback) => window.pixcode.onShareImport?.(callback) ?? (() => {}),
    notifyRendererReady: () => window.pixcode.notifyRendererReady(),
    syncTelemetryContext: (context) => window.pixcode.syncTelemetryContext(context),
    reportTelemetryEvent: (payload) => window.pixcode.reportTelemetryEvent(payload),
    reportArmsCustomEvent: (payload) => {
      recordArmsCustomEventForE2E(payload);
      return window.pixcode.reportArmsCustomEvent(payload);
    },
    getRendererActionTraceConfig: window.pixcode.getRendererActionTraceConfig
      ? () => window.pixcode.getRendererActionTraceConfig!()
      : undefined,
    onRendererActionTraceConfigChanged: window.pixcode.onRendererActionTraceConfigChanged
      ? (callback) => window.pixcode.onRendererActionTraceConfigChanged!(callback)
      : undefined,
    reportLocalTtftBatch: (batch) => window.pixcode.reportLocalTtftBatch(batch),
    reportRendererActionTraceBatch: window.pixcode.reportRendererActionTraceBatch
      ? (batch) => window.pixcode.reportRendererActionTraceBatch!(batch)
      : undefined,
    reportRendererHeapSample: window.pixcode.reportRendererHeapSample
      ? (sample) => window.pixcode.reportRendererHeapSample!(sample)
      : undefined,
    showTaskNotification: (payload) => window.pixcode.showTaskNotification(payload),
    // Extended system notification (§18.1 H8): only implemented on the desktop; Web and mobile remote control do not have these two methods, and the Renderer is treated as unsupported.
    showExtensionNotification: (payload) => window.pixcode.showExtensionNotification(payload),
    onExtensionNotificationClick: (handler) => window.pixcode.onExtensionNotificationClick(handler),
    syncWindowTabs: (paths) => window.pixcode.syncWindowTabs(paths),
    syncWebRemoteControlWorkspaces: (workspaces) =>
      window.pixcode.syncWebRemoteControlWorkspaces?.(workspaces),
    onWebRemoteControlReconnectWorkspace: (handler) =>
      window.pixcode.onWebRemoteControlReconnectWorkspace?.(handler) ?? (() => {}),
    onWebRemoteControlRendererAction: (handler) =>
      window.pixcode.onWebRemoteControlRendererAction?.(handler) ?? (() => {}),
    syncWindowUnreadCount: (count) => window.pixcode.syncWindowUnreadCount(count),
    syncActiveTaskSession: (sessionId) => window.pixcode.syncActiveTaskSession(sessionId),
    syncAppSettings: (patch) => window.pixcode.syncAppSettings?.(patch),
    // When the bridge is missing (old preload upgrade window), press supported to confirm, which is consistent with the current status of Windows, and the setting switch is available.
    getCloseToTrayCapability: () =>
      window.pixcode.getCloseToTrayCapability?.() ??
      Promise.resolve({ supported: true, gnomeLikeWithoutTray: false }),
    setShortcutRecordingActive: (active) => window.pixcode.setShortcutRecordingActive?.(active),
    onFocusTab: (handler) => window.pixcode.onFocusTab(handler),
    onNewTab: (handler) => window.pixcode.onNewTab(handler),
    onCloseActiveContextRequest: (handler) =>
      window.pixcode.onCloseActiveContextRequest?.(handler) ?? (() => {}),
    onOpenBrowserUrl: (handler) => window.pixcode.onOpenBrowserUrl?.(handler) ?? (() => {}),
    onEmbeddedBrowserPermissionPrompt: (handler) =>
      window.pixcode.onEmbeddedBrowserPermissionPrompt?.(handler) ?? (() => {}),
    resolveEmbeddedBrowserPermissionPrompt: (request) =>
      window.pixcode.resolveEmbeddedBrowserPermissionPrompt?.(request),
    getEmbeddedBrowserSitePermissions: () =>
      window.pixcode.getEmbeddedBrowserSitePermissions?.() ?? Promise.resolve({}),
    setEmbeddedBrowserSitePermission: (request) =>
      window.pixcode.setEmbeddedBrowserSitePermission?.(request) ?? Promise.resolve({}),
    clearEmbeddedBrowserSitePermissions: () =>
      window.pixcode.clearEmbeddedBrowserSitePermissions?.() ?? Promise.resolve({}),
    resetEmbeddedBrowserSitePermission: (request) =>
      window.pixcode.resetEmbeddedBrowserSitePermission?.(request) ?? Promise.resolve({}),
    onBrowserViewScreenshotSurfacePrepare: (handler) =>
      window.pixcode.onBrowserViewScreenshotSurfacePrepare?.(handler) ?? (() => {}),
    onBrowserViewScreenshotSurfaceRelease: (handler) =>
      window.pixcode.onBrowserViewScreenshotSurfaceRelease?.(handler) ?? (() => {}),
    browserViewScreenshotSurfaceReady: (payload) =>
      window.pixcode.browserViewScreenshotSurfaceReady?.(payload),
    ...desktopBrowserPlatformBridge,
    onNewTask: (handler) => window.pixcode.onNewTask(handler),
    onOpenWorkspace: (handler) => {
      // Old windows in development or after upgrade may still run preloads that do not expose onOpenWorkspace.
      // Calling renderer directly will crash on startup. This is the same as activateOrSetWorkspace for compatibility.
      // When the bridge is missing, only the native menu callback is disabled, which does not affect the application's continued opening.
      return window.pixcode.onOpenWorkspace?.(handler) ?? (() => {});
    },
    onOpenWorkspacePath: (handler) => window.pixcode.onOpenWorkspacePath?.(handler) ?? (() => {}),
    onOpenFeedbackDialog: (handler) => window.pixcode.onOpenFeedbackDialog?.(handler) ?? (() => {}),
    onOpenTicketsPanel: (handler) => window.pixcode.onOpenTicketsPanel?.(handler) ?? (() => {}),
    onWindowFullscreenChanged: (handler) => window.pixcode.onWindowFullscreenChanged(handler),
    getDesktopWindowChromeState: window.pixcode.getDesktopWindowChromeState
      ? () => window.pixcode.getDesktopWindowChromeState!()
      : undefined,
    onDesktopWindowChromeStateChanged: window.pixcode.onDesktopWindowChromeStateChanged
      ? (handler) => window.pixcode.onDesktopWindowChromeStateChanged!(handler)
      : undefined,
    getWindowControlsOverlayMetrics: () =>
      window.pixcode.getWindowControlsOverlayMetrics?.() ?? null,
    onWindowControlsOverlayChanged: (handler) =>
      window.pixcode.onWindowControlsOverlayChanged?.(handler) ?? (() => {}),
    getDesktopZoomLevel: () =>
      window.pixcode.getDesktopZoomLevel?.() ?? Promise.resolve({ zoomLevel: 0 }),
    onDesktopZoomLevelChanged: (handler) =>
      window.pixcode.onDesktopZoomLevelChanged?.(handler) ?? (() => {}),
    onTaskNotificationClick: (handler) => window.pixcode.onTaskNotificationClick(handler),
    exportLogs: () => window.pixcode.exportLogs(),
    captureWindowScreenshot: () =>
      window.pixcode.captureWindowScreenshot?.() ?? Promise.resolve(null),
    onUpdateReady: (callback) => window.pixcode.onUpdateReady(callback),
    onUpdateCheckResult: (callback) => window.pixcode.onUpdateCheckResult(callback),
    onUpdateStateChanged: (callback) =>
      window.pixcode.onUpdateStateChanged?.(callback) ?? (() => {}),
    getUpdateState: () =>
      window.pixcode.getUpdateState?.() ?? Promise.resolve({ kind: "idle", enabled: true }),
    downloadUpdate: () => window.pixcode.downloadUpdate?.() ?? Promise.resolve(),
    cancelUpdateDownload: () => window.pixcode.cancelUpdateDownload?.() ?? Promise.resolve(),
    openUpdateStatusWindow: () => window.pixcode.openUpdateStatusWindow?.() ?? Promise.resolve(),
    getAutoUpdatePreferences: () =>
      window.pixcode.getAutoUpdatePreferences?.() ??
      Promise.resolve({ autoDownloadAndInstallUpdates: false }),
    setAutoDownloadAndInstallUpdates: (enabled) =>
      window.pixcode.setAutoDownloadAndInstallUpdates?.(enabled) ?? Promise.resolve(),
    getDesktopSessionActivity: () =>
      window.pixcode.getDesktopSessionActivity?.() ??
      Promise.resolve({ runningAgentSessionCount: 0 }),
    getPixCodeStdioTapDevState: () =>
      window.pixcode.getPixCodeStdioTapDevState?.() ??
      Promise.resolve({ enabled: false, visible: false, logDir: "", statePath: "" }),
    executePreinstalledToolsCommand: (command) =>
      window.pixcode.executePreinstalledToolsCommand!(command),
    getPreinstalledToolsState: () => window.pixcode.getPreinstalledToolsState!(),
    onPreinstalledToolsState: (callback) =>
      window.pixcode.onPreinstalledToolsState?.(callback) ?? (() => {}),
    onSettingsChanged: (callback) => window.pixcode.onSettingsChanged?.(callback) ?? (() => {}),
    onApplicationLocaleChanged: (callback) =>
      window.pixcode.onApplicationLocaleChanged?.(callback) ?? (() => {}),
    onPostUpdateReleaseNotes: (callback) => window.pixcode.onPostUpdateReleaseNotes(callback),
    acknowledgePostUpdateReleaseNotes: (version) =>
      window.pixcode.acknowledgePostUpdateReleaseNotes(version),
    skipUpdateVersion: (version) =>
      window.pixcode.skipUpdateVersion?.(version) ?? Promise.resolve(),
    quitAndInstallUpdate: () => window.pixcode.quitAndInstallUpdate(),
    getInstalledEditors: (filePath) => window.pixcode.getInstalledEditors(filePath),
    getFileApplications: (target) => window.pixcode.getFileApplications(target),
    openFileWithApplication: (applicationId, target) =>
      window.pixcode.openFileWithApplication(applicationId, target),
    getApplicationIcon: (bundleId) =>
      window.pixcode.getApplicationIcon?.(bundleId) ?? Promise.resolve(null),
    openInEditor: (editorId, path, editorOptions) =>
      window.pixcode.openInEditor(editorId, path, editorOptions),
    executeDesktopCommand: (command) => window.pixcode.executeDesktopCommand(command),
    setApplicationLocale: (locale) => window.pixcode.setApplicationLocale(locale),
    setReplyLanguage: (language) => window.pixcode.setReplyLanguage(language),
    getSystemLocale: () =>
      window.pixcode.getSystemLocale?.() ??
      Promise.resolve(resolveLocaleFromLanguageTag(navigator.language)),
    setTitleBarTheme: (theme) => window.pixcode.setTitleBarTheme(theme),
    getDeviceId: () =>
      (window as Window & { __PIXCODE_DEVICE_ID__?: string }).__PIXCODE_DEVICE_ID__ ?? "",
  };
}
