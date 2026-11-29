import type {
  DesktopCommandId,
  DesktopZoomState,
  DesktopWindowChromeState,
  DesktopTitleBarTheme,
  CuaAccessibilitySettingsResult,
  OpenCuaPermissionOnboardingOptions,
  PrepareCuaHelperPermissionDragResult,
  AppSettings,
  BrowserViewOperationPayload,
  BrowserViewScreenshotSurfacePreparePayload,
  BrowserViewScreenshotSurfaceReadyPayload,
  BrowserViewScreenshotSurfaceReleasePayload,
  BrowserViewViewportChangedPayload,
  BrowserViewCloseTabNotification,
  BrowserViewCloseTabRequest,
  BrowserViewPromoteDraftTabsRequest,
  BrowserViewResidencyReportPayload,
  BrowserViewResidencyTransitionPayload,
  BrowserViewRestoredTabShell,
  BrowserViewRestoreTabsRequest,
  BrowserViewportSize,
  ChromeBrowserDataImportResult,
  DockerContainerInfo,
  EmbeddedBrowserOpenUrlRequest,
  EmbeddedBrowserPermissionPromptEvent,
  EmbeddedBrowserPermissionResolveRequest,
  EmbeddedBrowserSitePermissionUpdateRequest,
  EmbeddedBrowserSitePermissionResetRequest,
  EmbeddedBrowserSitePermissionsSnapshot,
  EditorInfo,
  ApplicationIconInfo,
  ApplicationIconRequest,
  Locale,
  WebRemoteControlContext,
  WebRemoteControlReconnectWorkspaceRequest,
  WebRemoteControlReconnectWorkspaceResult,
  WebRemoteControlRendererActionRequest,
  WebRemoteControlRendererActionResult,
  WebRemoteControlStartOperationResult,
  WebRemoteControlStatus,
  WebRemoteControlWorkspaceTarget,
  OAuthStateRegistration,
  WebRemoteControlAuthStateChange,
  PostUpdateReleaseNotesPayload,
  RemoteConnectionRuntimeLog,
  RemoteSessionClosedEvent,
  RemoteTarget,
  SSHConfigAliasOption,
  RendererTelemetryEventPayload,
  RendererActionTraceBatchV1,
  RendererActionTraceConfigV1,
  RendererHeapSample,
  TelemetryRendererContext,
  TaskNotificationPayload,
  WindowScreenshotResult,
  EmbeddedBrowserDataClearResult,
  WSLDistro,
  UpdateCheckResultPayload,
  UpdateStatePayload,
  OpenInEditorOptions,
} from "@pixcode/shared";

/**
 * window.pixcode type definitions — only platform operations requiring the main process.
 *
 * Credential management has migrated to ICredentialService (via RPC) and no longer goes through this interface.
 */
declare global {
  interface Window {
    /** Plugin UI sandbox preload namespace; undefined under older preloads. */
    pixcodePluginSandbox?: {
      supportsRetainedMove?: boolean;
      setExecutionActive?(sandboxId: string, initId: number, active: boolean): Promise<void>;
      copyImage?(
        input: import("@pixcode/shared/mcp-apps").PluginSandboxCaptureRequest,
      ): Promise<void>;
      getOwnerWebContentsId(): Promise<number>;
      disposeSandbox(sandboxId: string, initId?: number): Promise<void>;
      consumeUserGesture(sandboxId: string): Promise<boolean>;
    };
    pixcode: {
      connectRemote(
        options: RemoteTarget,
        requestId?: string,
        context?: {
          workspacePath: string;
          workspaceIdentity?: string;
          connectTrigger?: import("@pixcode/shared").RemoteWorkspaceConnectTrigger;
        },
      ): Promise<{ success: boolean; error?: string; sessionId?: string }>;
      requestSourceSettingsAttachment?(sourceServerId: string): Promise<{ attachmentId: string }>;
      /** Cancel an in-progress remote connection in the current window */
      cancelPendingRemoteConnection?(requestId?: string): Promise<void>;
      /**
       * Bind the canonical workspace context of a remote logical session.
       * Returns `{ success: false, reasonCode }` instead of rejecting on failure, because Errors
       * thrown by preload lose `code`/`retryable` across contextBridge. Callers must unwrap via `unwrapRemoteWorkspaceBindResult`.
       */
      bindRemoteWorkspaceSessionContext?(context: {
        remoteSessionId: string;
        workspacePath: string;
        workspaceIdentity?: string;
      }): Promise<import("@pixcode/shared").BindRemoteWorkspaceSessionContextIpcResult>;
      /** Start Web remote control for the current workspace */
      startWebRemoteControl(
        context: WebRemoteControlContext,
      ): Promise<WebRemoteControlStartOperationResult>;
      /** Stop Web remote control for the current window */
      stopWebRemoteControl(): Promise<void>;
      /** Query Web remote control status for the current window */
      getWebRemoteControlStatus(): Promise<WebRemoteControlStatus>;
      /** Subscribe to Web remote control status changes in the current window */
      onWebRemoteControlStatusChanged?(
        handler: (status: WebRemoteControlStatus) => void,
      ): () => void;
      /** Dispose the remote session in the current window */
      disposeRemoteSession(sessionId: string): Promise<void>;
      /** Check whether local Docker daemon is available */
      isDockerAvailable(): Promise<boolean>;
      /** List available local WSL distributions */
      listWSLDistros(): Promise<WSLDistro[]>;
      /** List currently connectable Docker containers */
      listDockerContainers(): Promise<DockerContainerInfo[]>;
      /** List SSH config aliases on the local machine for quick form filling */
      listSSHConfigAliases(): Promise<SSHConfigAliasOption[]>;
      /** Forward renderer logs to the main process via IPC for unified storage */
      log(level: "info" | "warn" | "error", args: unknown[]): void;
      /** Open system directory picker; returns selected path or null */
      selectDirectory(): Promise<string | null>;
      /** Open system multi-directory picker; returns empty array if canceled */
      selectDirectories(): Promise<string[]>;
      /** Open system file picker; returns selected file path or null */
      selectFile(): Promise<string | null>;
      /** Open system multi-file picker; returns selected file paths or empty array if canceled */
      selectFiles?(): Promise<string[]>;
      /** Save a file using the native system Save As dialog */
      saveFile?(
        payload: import("@pixcode/shared").SaveFileRequest,
      ): Promise<import("@pixcode/shared").SaveFileResult>;
      /** Export the current page's print media layout as PDF (Chromium print engine, vector text) */
      printPageToPdf?(): Promise<import("@pixcode/shared").PrintPageToPdfResult>;
      /** Capture the current viewport of the embedded browser guest as PNG in main (calling `<webview>.capturePage` in renderer crashes) */
      captureBrowserGuestPage?(
        payload: import("@pixcode/shared").CaptureBrowserGuestPageRequest,
      ): Promise<import("@pixcode/shared").CaptureBrowserGuestPageResult>;
      /** Resolve real local path from a Web File obtained via system drag/drop or file input */
      getPathForFile?(file: File): string | null;
      /** "Open as file" for dwf artifacts: materialize a revision's bytes to a local copy and return its path */
      materializeWorkflowArtifactFile(
        payload: import("@pixcode/shared").MaterializeWorkflowArtifactFileRequest,
      ): Promise<import("@pixcode/shared").MaterializeWorkflowArtifactFileResult>;
      /** Subscribe to remote connection runtime logs in the current window; returns disposer */
      onRemoteConnectionLog(handler: (entry: RemoteConnectionRuntimeLog) => void): () => void;
      /** Subscribe to remote workspace session closed events; returns disposer */
      onRemoteSessionClosed(handler: (event: RemoteSessionClosedEvent) => void): () => void;
      /** Check whether a directory is already open in another window */
      activateOrSetWorkspace?(path: string): Promise<{ activated: boolean }>;
      /** Sync all tab workspace paths of the current window to the main process */
      syncWindowTabs(paths: string[]): void;
      /** Sync switchable workspaces allowed for Web remote control in the current window */
      syncWebRemoteControlWorkspaces?(workspaces: WebRemoteControlWorkspaceTarget[]): void;
      /** Register callback for mobile Web remote control workspace reconnect requests */
      onWebRemoteControlReconnectWorkspace?(
        handler: (
          request: WebRemoteControlReconnectWorkspaceRequest,
        ) => Promise<WebRemoteControlReconnectWorkspaceResult>,
      ): () => void;
      /** Register callback for mobile remote control actions (pin/archive/new local project) */
      onWebRemoteControlRendererAction?(
        handler: (
          request: WebRemoteControlRendererActionRequest,
        ) => Promise<WebRemoteControlRendererActionResult>,
      ): () => void;
      /** Sync unread task count of the current window to the main process */
      syncWindowUnreadCount(count: number): void;
      syncActiveTaskSession(sessionId: string | null): void;
      /** Sync app settings that the main process needs to observe immediately */
      syncAppSettings?(patch: Partial<AppSettings>): void;
      /** Query close-to-tray capability (Linux disabled check; spec: docs/desktop/linux-close-to-tray.md) */
      getCloseToTrayCapability?(): Promise<import("@pixcode/shared").DesktopCloseToTrayCapability>;
      /** Register callback for main process requesting focus on a specific workspace tab; returns disposer */
      onFocusTab(handler: (path: string) => void): () => void;
      /** Register callback for main process triggering a new tab; returns disposer */
      onNewTab(handler: () => void): () => void;
      /** Register callback for embedded browser webview requesting to open a new page; returns disposer */
      onOpenBrowserUrl?(handler: (request: EmbeddedBrowserOpenUrlRequest) => void): () => void;
      /** Register callback for embedded browser permission / source / device picker prompts; returns disposer */
      onEmbeddedBrowserPermissionPrompt?(
        handler: (event: EmbeddedBrowserPermissionPromptEvent) => void,
      ): () => void;
      /** Send user's decision for an embedded browser permission prompt */
      resolveEmbeddedBrowserPermissionPrompt?(
        request: EmbeddedBrowserPermissionResolveRequest,
      ): void;
      /** Read embedded browser site permission records (Settings "Site Permissions" page) */
      getEmbeddedBrowserSitePermissions?(): Promise<EmbeddedBrowserSitePermissionsSnapshot>;
      /** Update or remove a single site permission */
      setEmbeddedBrowserSitePermission?(
        request: EmbeddedBrowserSitePermissionUpdateRequest,
      ): Promise<EmbeddedBrowserSitePermissionsSnapshot>;
      /** Clear all site permission records */
      clearEmbeddedBrowserSitePermissions?(): Promise<EmbeddedBrowserSitePermissionsSnapshot>;
      /** Reset all permission records for a single site */
      resetEmbeddedBrowserSitePermission?(
        request: EmbeddedBrowserSitePermissionResetRequest,
      ): Promise<EmbeddedBrowserSitePermissionsSnapshot>;
      onBrowserViewReady?(
        handler: (payload: {
          workspaceKey: string;
          remoteSessionId?: string;
          sessionId: string;
          tabId: string;
          browserId: string;
          browserGeneration: number;
        }) => void,
      ): () => void;
      onBrowserViewOperation?(handler: (payload: BrowserViewOperationPayload) => void): () => void;
      onBrowserViewVisibility?(
        handler: (payload: {
          visible: boolean;
          workspaceKey: string;
          remoteSessionId: string | undefined;
          sessionId: string;
          tabId?: string;
          browserId: string;
          browserGeneration: number;
        }) => void,
      ): () => void;
      onBrowserViewViewportChanged?(
        handler: (payload: BrowserViewViewportChangedPayload) => void,
      ): () => void;
      onBrowserViewScreenshotSurfacePrepare?(
        handler: (payload: BrowserViewScreenshotSurfacePreparePayload) => void,
      ): () => void;
      onBrowserViewScreenshotSurfaceRelease?(
        handler: (payload: BrowserViewScreenshotSurfaceReleasePayload) => void,
      ): () => void;
      browserViewScreenshotSurfaceReady?(payload: BrowserViewScreenshotSurfaceReadyPayload): void;
      onBrowserViewCloseTab?(
        handler: (payload: BrowserViewCloseTabNotification) => void,
      ): () => void;
      onBrowserViewSuspend?(
        handler: (payload: BrowserViewResidencyTransitionPayload) => void,
      ): () => void;
      onBrowserViewRestore?(
        handler: (payload: BrowserViewResidencyTransitionPayload) => void,
      ): () => void;
      /** Register callback for main process triggering a new task; returns disposer */
      onNewTask(handler: () => void): () => void;
      /** Register callback for main process triggering opening a workspace; returns disposer */
      onOpenWorkspace?(handler: () => void): () => void;
      /** Register callback for main process opening a local workspace directory via deep link; returns disposer */
      onOpenWorkspacePath?(handler: (path: string) => void): () => void;
      /** Register callback for window fullscreen state changes; returns disposer */
      onWindowFullscreenChanged(handler: (isFullscreen: boolean) => void): () => void;
      /** Read window maximized state and native rounded-corner capability */
      getDesktopWindowChromeState?(): Promise<DesktopWindowChromeState>;
      /** Subscribe to window maximized state and native rounded-corner capability changes */
      onDesktopWindowChromeStateChanged?(
        handler: (state: DesktopWindowChromeState) => void,
      ): () => void;
      /** Read current desktop window page zoom level */
      getDesktopZoomLevel?(): Promise<DesktopZoomState>;
      /** Subscribe to current desktop window page zoom level changes */
      onDesktopZoomLevelChanged?(handler: (state: DesktopZoomState) => void): () => void;
      /** Register callback for navigating to a task after clicking a system notification; returns disposer */
      onTaskNotificationClick(handler: (taskId: string) => void): () => void;
      /** Open an external URL */
      openExternal(url: string): void;
      /** Query whether a community entry is available for the current locale */
      canOpenCommunity(locale: Locale): Promise<boolean>;
      /** Open the specified path in the system file manager */
      openInFileManager(path: string): Promise<{ success: boolean; error?: string }>;
      /** Open a local file with the system default application */
      openExternalFile(path: string): Promise<{ success: boolean; error?: string }>;
      /** Open full PixCode Computer Use permission onboarding */
      openCuaPermissionOnboarding?(
        options?: OpenCuaPermissionOnboardingOptions,
      ): Promise<CuaAccessibilitySettingsResult>;
      /** Cancel only the onboarding participant initiated by the current renderer with operationId. */
      cancelCuaPermissionOnboarding?(operationId: string): void;
      /** Prewarm and cache verified Helper path so dragstart can call startDrag synchronously */
      prepareCuaHelperPermissionDrag?(): Promise<PrepareCuaHelperPermissionDragResult>;
      /** Drag Helper.app from the permission popover to the macOS permissions list */
      startCuaHelperPermissionDrag?(): void;
      /** Register OAuth state for deep link routing */
      registerOAuthState(payload: OAuthStateRegistration): void;
      notifyWebRemoteControlAuthStateChanged(change: WebRemoteControlAuthStateChange): void;
      /** Register OAuth deep link callback; returns disposer */
      onOAuthCallback(cb: (url: string) => void): () => void;
      /** Register payment deep link callback; returns disposer */
      onPaymentCallback(cb: (url: string) => void): () => void;
      /** Notify main process that renderer is ready */
      notifyRendererReady(): void;
      /** Sync current renderer telemetry context to main process */
      syncTelemetryContext(context: TelemetryRendererContext): void;
      /** Report a business telemetry event via the main process */
      reportTelemetryEvent(payload: RendererTelemetryEventPayload): Promise<void>;
      /** Read Desktop Renderer user action trace rollout config. */
      getRendererActionTraceConfig?(): Promise<RendererActionTraceConfigV1>;
      /** Subscribe to Renderer user action trace rollout config changes. */
      onRendererActionTraceConfigChanged?(
        callback: (config: RendererActionTraceConfigV1) => void,
      ): () => void;
      /** Send a completed ui_action batch; Main does not return a business result. */
      reportRendererActionTraceBatch?(batch: RendererActionTraceBatchV1): void;
      /** 60-second heap reading from main window renderer; one-way send, Main sends no ack. */
      reportRendererHeapSample?(sample: RendererHeapSample): void;
      /** Show system notification for a task state */
      showTaskNotification(payload: TaskNotificationPayload): void;
      /** Export logs: zip ~/.pixcode/v2 and external agent logs and reveal in Finder */
      exportLogs(): Promise<{
        success: boolean;
        path?: string;
        error?: string;
      }>;
      /** Capture current window screenshot to include context with error feedback */
      captureWindowScreenshot?(): Promise<WindowScreenshotResult | null>;
      browserViewAttachGuest?(payload: {
        key: string;
        webContentsId: number;
        active?: boolean;
        workspaceKey?: string;
        remoteSessionId?: string;
        sessionId?: string;
        residencyGeneration?: number;
      }): Promise<void>;
      /** Let main cleanly detach the old guest's CDP before rebuilding `<webview>`. */
      browserViewDetachGuest?(payload: { key: string; webContentsId: number }): Promise<boolean>;
      browserViewCloseTab?(payload: BrowserViewCloseTabRequest): Promise<void>;
      browserViewReportResidency?(payload: BrowserViewResidencyReportPayload): Promise<void>;
      browserViewPromoteDraftTabs?(payload: BrowserViewPromoteDraftTabsRequest): Promise<string[]>;
      browserViewSuspendReady?(payload: { tabId: string; generation: number }): Promise<void>;
      browserViewEnsureResident?(payload: BrowserViewCloseTabRequest): Promise<void>;
      browserViewRestoreTabs?(
        payload: BrowserViewRestoreTabsRequest,
      ): Promise<BrowserViewRestoredTabShell[]>;
      /** Write back renderer free-form size to main. */
      browserViewUpdateViewport?(payload: {
        tabId: string;
        viewport: BrowserViewportSize | null;
      }): Promise<void>;
      /** One-time import of embedded browser data from auto-discovered Chrome Profile. */
      importChromeBrowserData?(
        options?: import("@pixcode/shared").ChromeBrowserDataImportOptions,
      ): Promise<ChromeBrowserDataImportResult>;
      /** Clear embedded browser cache or all site data. */
      clearEmbeddedBrowserData?(mode: "cache" | "all"): Promise<EmbeddedBrowserDataClearResult>;
      /** Register callback when a new version has finished downloading; returns disposer */
      onUpdateReady(callback: (version: string) => void): () => void;
      /** Register callback for manual "Check for Updates" result; returns disposer */
      onUpdateCheckResult(callback: (payload: UpdateCheckResultPayload) => void): () => void;
      /** Register continuous auto-update state changes; returns disposer */
      onUpdateStateChanged?(callback: (payload: UpdateStatePayload) => void): () => void;
      /** Actively read current auto-update state */
      getUpdateState?(): Promise<UpdateStatePayload>;
      /** Start downloading the currently discovered update */
      downloadUpdate?(): Promise<void>;
      /** Cancel the currently downloading update */
      cancelUpdateDownload?(): Promise<void>;
      /** Open or focus the standalone update status window */
      openUpdateStatusWindow?(): Promise<void>;
      /** Read auto-update preference */
      getAutoUpdatePreferences?(): Promise<{
        autoDownloadAndInstallUpdates: boolean;
      }>;
      /** Write "Automatically download and install updates" preference */
      setAutoDownloadAndInstallUpdates?(enabled: boolean): Promise<void>;
      /** Skip the currently discovered update version */
      skipUpdateVersion?(version: string): Promise<void>;
      /** Register application locale change; returns disposer */
      onApplicationLocaleChanged?(callback: (locale: Locale) => void): () => void;
      /** Subscribe to notifications after the main process modifies settings */
      onSettingsChanged?(callback: () => void): () => void;
      /** Query count of running desktop sessions */
      getDesktopSessionActivity?(): Promise<{
        runningAgentSessionCount: number;
      }>;
      /** Register post-update release notes callback; returns disposer */
      onPostUpdateReleaseNotes(
        callback: (payload: PostUpdateReleaseNotesPayload) => void,
      ): () => void;
      /** Mark current release notes as read */
      acknowledgePostUpdateReleaseNotes(version: string): Promise<void>;
      /** User confirms restart to install update */
      quitAndInstallUpdate(): Promise<void>;
      /** Get installed editors/terminals list (with icons) */
      getInstalledEditors(filePath?: string): Promise<EditorInfo[]>;
      /** Get system application icon by compatible bundle id or structured locator */
      getApplicationIcon?(
        request: string | ApplicationIconRequest,
      ): Promise<ApplicationIconInfo | null>;
      /** Open path in specified editor */
      openInEditor(
        editorId: string,
        path: string,
        options?: OpenInEditorOptions,
      ): Promise<{ success: boolean; error?: string }>;
      /** Execute desktop window-level command */
      executeDesktopCommand(command: DesktopCommandId): Promise<void>;
      /** Sync application menu locale */
      setApplicationLocale(locale: Locale): Promise<void>;
      /** Save Agent reply language (empty string clears) */
      setReplyLanguage(language: string): Promise<void>;
      /** Read host system locale */
      getSystemLocale?(): Promise<Locale>;
      /** Sync titlebar light/dark theme */
      setTitleBarTheme(theme: DesktopTitleBarTheme): Promise<void>;
    };
  }
}
