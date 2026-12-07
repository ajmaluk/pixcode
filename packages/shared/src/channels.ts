import type { WebRemoteControlAuthStateChange } from "./web-remote-control.js";
/* eslint-disable max-lines -- Communication channels and request-response mappings must be centrally defined to avoid cross-process channel string scattering. */
import type {
  ResourceUsageSnapshot,
  LoadCliMcpFromUserDirectoryRequest,
  LoadCliMcpFromUserDirectoryResult,
  MigrateLegacyCommonMcpRequest,
  MigrateLegacyCommonMcpResult,
  SaveCliMcpToUserDirectoryRequest,
} from "./index.js";
import type { OAuthStateRegistration } from "./oauth.js";
import type { GitHubConnectionStatus } from "./github-connection.js";
import type { GitLabConnectionStatus } from "./gitlab-connection.js";
import type {
  WebRemoteControlContext,
  WebRemoteControlReconnectWorkspaceRequest,
  WebRemoteControlReconnectWorkspaceResult,
  WebRemoteControlStartOperationResult,
  WebRemoteControlStatus,
  WebRemoteControlWorkspaceTarget,
} from "./web-remote-control.js";
import type {
  WebRemoteControlRendererActionRequest,
  WebRemoteControlRendererActionResult,
} from "#src/web-remote-relay/index.js";
import type { AppSettings, Locale } from "./protocol.js";
import type { StorageCleanRequest, StorageCleanResult, StorageUsageSnapshot } from "./storage.js";
import type {
  ArmsCustomEventPayload,
  ConfigureFinalArmsCustomEventE2ERequest,
  FinalArmsCustomEventE2EEntry,
  RendererTelemetryEventPayload,
  TelemetryRendererContext,
} from "./telemetry.js";
import type {
  RendererActionTraceBatchV1,
  RendererActionTraceConfigV1,
} from "./rendererActionTrace.js";
import type { RendererHeapSample } from "./validation.js";
import type {
  ExtensionNotificationClick,
  ExtensionNotificationPayload,
  NotificationsShowResult,
} from "#src/extension-host/notifications.js";
import type {
  CancelPendingRemoteConnectionRequest,
  BindRemoteWorkspaceSessionContextRequest,
  BrowserViewScreenshotSurfacePreparePayload,
  BrowserViewScreenshotSurfaceReadyPayload,
  BrowserViewScreenshotSurfaceReleasePayload,
  BrowserViewCloseTabNotification,
  BrowserViewCloseTabRequest,
  BrowserViewPromoteDraftTabsRequest,
  BrowserViewResidencyReportPayload,
  BrowserViewResidencyTransitionPayload,
  BrowserViewRestoredTabShell,
  BrowserViewRestoreTabsRequest,
  BrowserViewViewportChangedPayload,
  ConnectRemoteRequest,
  DesktopCommandId,
  DesktopTitleBarTheme,
  DockerContainerInfo,
  EmbeddedBrowserOpenUrlRequest,
  EmbeddedBrowserPermissionPromptEvent,
  EmbeddedBrowserPermissionResolveRequest,
  EmbeddedBrowserSitePermissionUpdateRequest,
  EmbeddedBrowserSitePermissionResetRequest,
  EmbeddedBrowserSitePermissionsSnapshot,
  EditorInfo,
  FileApplicationInfo,
  FileApplicationTarget,
  CreateTempTextAttachmentRequest,
  CreateTempTextAttachmentResult,
  MaterializeWorkflowArtifactFileRequest,
  MaterializeWorkflowArtifactFileResult,
  SaveFileRequest,
  SaveFileResult,
  PrintPageToPdfResult,
  MicrophoneAccessResetResult,
  MicrophoneAccessResult,
  MicrophoneSettingsTarget,
  CaptureBrowserGuestPageRequest,
  CaptureBrowserGuestPageResult,
  OpenInEditorOptions,
  PostUpdateReleaseNotesPayload,
  RemoteSessionClosedEvent,
  RemoteSessionReconnectedEvent,
  SSHConfigAliasOption,
  TaskNotificationPayload,
  WSLDistro,
  UpdateCheckResultPayload,
  UpdateStatePayload,
  DesktopZoomState,
  DesktopWindowChromeState,
  WindowControlsOverlayMetrics,
  WindowControlsOverlayReadyPayload,
} from "./platform.js";
import type { BrowserViewportSize } from "./browser-use/command-metadata.js";
import type {
  CuaAccessibilitySettingsResult,
  OpenCuaPermissionOnboardingOptions,
  PrepareCuaHelperPermissionDragResult,
} from "./cuaAccessibilitySettings.js";

// ============================================================================
// RPC service channel - transmitted through ChannelServer/ChannelClient
// ============================================================================

/** RPC service channel name. Corresponds to ServiceDescriptor.channelName. */
export const ServiceChannels = {
  File: "file",
  MediaPreview: "media-preview",
  System: "system",
  Terminal: "terminal",
  /** Git service */
  Git: "git",
  /** Git checkpoint service */
  GitCheckpoint: "git-checkpoint",
  Setting: "setting",
  /** Credential management (migrated from main IPC to host RPC) */
  Credential: "credential",
  /** Computer Use Helper macOS permission service */
  CuaPermission: "cua-permission",
  /** producer-owned PiP session presentation client */
  CuaPipSession: "cua-pip-session",
  /** Cross-window broadcast */
  Broadcast: "broadcast",
  /** PixCode task wrapper service */
  PixCodeTask: "pixcode-task",
  /** Window Host aggregation workspace/task projection and list writing routing */
  WindowController: "window-controller",
  /** PixCode Protocol agent service */
  PixCodeAgent: "pixcode-agent",
  /** PixCode session application service */
  PixCodeSession: "pixcode-session",
  Project: "project",
  /** Managed worktree task management (list, delete, origin, fork to new worktree), local desktop Host only. */
  ManagedWorktrees: "managed-worktrees",
  TaskGroups: "task-groups",
  RemoteProjects: "remote-projects",
  /** The window directory of the remote attachment on the mobile phone; the original project continues to belong to the workspace. */
  WindowProject: "window-project",
  WindowRemoteProjects: "window-remote-projects",
  WindowProjectChanges: "window-project-changes",
  /** Session sharing publishing, preview and continuation API orchestration */
  ConversationShare: "conversation-share",
  /** File system monitoring service */
  FileWatcher: "file-watcher",
  /** OAuth authentication service */
  OAuth: "oauth",
  /** New Provider Config settings read and write Facade */
  ProviderSettings: "provider-settings",
  /** Model selection Facade for new Provider Registry */
  ModelSelection: "model-selection",
  /** Remote Environment internal Provider Provisioning target */
  ProviderProvisioningTarget: "provider-provisioning-target",
  /** Source Server side workspace identity resolution service */
  SourceServerWorkspace: "source-server-workspace",
  /** Desktop Host's Source Server directory and connection management service */
  SourceServerManagement: "source-server-management",
  /** Desktop Host's data synchronization device status (record the last synchronization result according to sourceServerId, only registered locally) */
  DeviceSyncState: "device-sync-state",
  /** Data sync page model provider for Desktop Host: read/retry Main coordinator's Provisioning lane (native registration only) */
  ProviderProvisioningStatus: "provider-provisioning-status",
  /** Desktop Host extension facade (docs/plugins/extension-host.md): contribution table, extension process status, commands, reloading (only local registration) */
  Extensions: "extensions",
  /** Desktop Host's extended view facade (docs/plugins/extension-host.md §8): view instances, page requests and notifications, views.open (only local registration) */
  ExtensionViews: "extension-views",
  /** Desktop Host's extension authorization facade (docs/plugins/extension-host.md §17.7): grant, revocation, authorization status, activation confirmation, recent operations (only local registration) */
  ExtensionGrants: "extension-grants",
  /** Local usage statistics service */
  UsageStats: "usage-stats",
  /** Coding Plan subscription purchase service */
  CodingPlanSubscription: "coding-plan-subscription",
  ClientConfig: "client-config",
  /** PixCode client scene configuration service */
  ClientScenes: "client-scenes",
  CloudContent: "cloud-content",
  MarketingTouch: "marketing-touch",
  /** Voice input for desktop Host: connect to pixcode-server ASR (docs/chat/composer-voice-input.md, only local base connection) */
  VoiceInput: "voice-input",
  /** Skills Management Services */
  Skills: "skills",
  /** SSH remote skills synchronization service */
  SkillSync: "skill-sync",
  /** SSH remote MCP synchronization service */
  McpSync: "mcp-sync",
  /** SSH remote plugin synchronization service */
  PluginSync: "plugin-sync",
  /** Data synchronization: User configuration synchronization channel shared by sub-agents, commands, and hooks (distinguished by category, not included in the mobile phone whitelist) */
  UserConfigSync: "user-config-sync",
  /** Plug-in management service */
  Plugins: "plugins",
  /** Settings page plug-in management service (the UI platform capabilities have converged and are no longer directly exposed to pixcodeAgentService) */
  PluginManagement: "plugin-management",
  /** Plug-in UI sandbox bridge: host reads ui:// resources and registers with main, proxying UI to initiate tool calls */
  PluginUiBridge: "plugin-ui-bridge",
  PluginUiSampling: "plugin-ui-sampling",
  PluginUiAppTools: "plugin-ui-app-tools",
  /** Subagents Management Services */
  Subagents: "subagents",
  /** Commands management service */
  Commands: "commands",
  /** Hooks management service */
  Hooks: "hooks",
  /** Memory management service */
  Memory: "memory",
  /** OutputStyle management service */
  OutputStyle: "output-style",
  /** Start the settings synchronization service for the first time */
  SettingsSync: "settings-sync",
  /** Bots remote chat control service */
  Bots: "bots",
  /** User feedback work order service */
  Feedback: "feedback",
  /** Composer attachment pre-transmission service between host-local and remote runtime */
  PromptAttachmentTransfer: "prompt-attachment-transfer",
  /** Free time task management service (independent of the automation service surface) */
  OffPeakTask: "off-peak-task",
  /** Highspeed accelerator card extraction and sharing service */
  HighspeedCard: "highspeed-card",
  /** Onboarding completes the recording service (local persistence, subsequent upload to the server) */
  OnboardingRecord: "onboarding-record",
} as const;

export type ServiceChannelName = (typeof ServiceChannels)[keyof typeof ServiceChannels];

// ============================================================================
// Platform Channel - Operations that only the Desktop main process can handle (Electron IPC)
// ============================================================================

/** Electron IPC channel name. Only used between preload ↔ main. */
export const PlatformChannels = {
  ExecutePreinstalledToolsCommand: "pixcode:preinstalled-tools:command",
  GetPreinstalledToolsState: "pixcode:preinstalled-tools:get-state",
  PreinstalledToolsState: "pixcode:preinstalled-tools:state",
  /** renderer → main: Release the plug-in UI sandbox (close ports, remove protocol handler, clear partition) */
  PluginSandboxDispose: "pixcode:plugin-sandbox-dispose",
  PluginSandboxCopyImage: "pixcode:plugin-sandbox-copy-image",
  PluginSandboxExecutionActive: "pixcode:plugin-sandbox-execution-active",
  /** renderer → main: one-time consumption plug-in UI sandbox guest user gesture token */
  PluginSandboxConsumeUserGesture: "pixcode:plugin-sandbox-consume-user-gesture",
  /** renderer → main: Query its own webContents id as the owner registered in the sandbox */
  PluginSandboxOwnerWebContentsId: "pixcode:plugin-sandbox-owner-web-contents-id",
  /** Open the system directory selection box */
  SelectDirectory: "pixcode:select-directory",
  /** Open the system multi-directory selection box */
  SelectDirectories: "pixcode:select-directories",
  /** Open the system file selection box */
  SelectFile: "pixcode:select-file",
  /** Open the system multiple file selection box */
  SelectFiles: "pixcode:select-files",
  /** Renderer → Main: Write host ~/.pixcode temporary text attachment */
  CreateTempTextAttachment: "pixcode:create-temp-text-attachment",
  /** Renderer → Main: Put the bytes of a certain version of the dwf product into a local copy ("open as a file") */
  MaterializeWorkflowArtifactFile: "pixcode:materialize-workflow-artifact-file",
  /** Renderer → Main: Save files via native save as dialog */
  SaveFile: "pixcode:save-file",
  /** Renderer → Main: Use the Chromium print engine to export the print media layout of the current page to PDF */
  PrintToPdf: "pixcode:print-to-pdf",
  /** Renderer → Main: Check and request system microphone permissions as needed */
  MicrophoneAccess: "pixcode:microphone-access",
  /** Renderer → Main: macOS resets the microphone authorization record of this App and requests it again */
  ResetMicrophoneAccess: "pixcode:reset-microphone-access",
  /** Renderer → Main: Open the system microphone permissions/voice input settings page */
  OpenMicrophoneSettings: "pixcode:open-microphone-settings",
  /** Renderer → Main: Capture the built-in browser guest's current viewport as PNG in main (the capturePage on the renderer side will crash) */
  CaptureBrowserGuestPage: "pixcode:capture-browser-guest-page",
  /** Main → Renderer: Forward remote connection process log */
  RemoteConnectionLog: "pixcode:remote-connection-log",
  /** Main → Renderer: The remote workspace session has been closed */
  RemoteSessionClosed: "pixcode:remote-session-closed",
  /** Main → Renderer: Source The logical session after automatic reconnection has been replaced and completed port ready */
  RemoteSessionReconnected: "pixcode:remote-session-reconnected",
  /** Check if the directory is open in another window, if so activate this window */
  ActivateOrSetWorkspace: "pixcode:activate-or-set-workspace",
  /** Establish SSH remote connection */
  ConnectRemote: "pixcode:connect-remote",
  /** Desktop Renderer → Main: Create configuration-specific attachments for online Sources */
  RequestSourceSettingsAttachment: "pixcode:request-source-settings-attachment",
  /** Cancel the remote connection in progress in the current window */
  CancelPendingRemoteConnection: "pixcode:cancel-pending-remote-connection",
  /** Renderer → Main: Bind the canonical workspace context of the remote logical session */
  BindRemoteWorkspaceSessionContext: "pixcode:bind-remote-workspace-session-context",
  /** Enable Web remote control for the current workspace */
  StartWebRemoteControl: "pixcode:start-web-remote-control",
  /** Close the web remote control of the current window */
  StopWebRemoteControl: "pixcode:stop-web-remote-control",
  /** Query the Web remote control status of the current window */
  GetWebRemoteControlStatus: "pixcode:get-web-remote-control-status",
  /** Renderer → Main: OAuth session change notification, does not carry credentials */
  WebRemoteControlAuthStateChanged: "pixcode:web-remote-control-auth-state-changed",
  /** Main → Renderer: Current window Web remote control status change */
  WebRemoteControlStatusChanged: "pixcode:web-remote-control-status-changed",
  /** Renderer → Main: Query GitHub CLI connection status (without token) */
  GetGitHubConnectionStatus: "pixcode:get-github-connection-status",
  /** Renderer → Main: Authorize to connect to GitHub through the GitHub CLI web page */
  ConnectGitHub: "pixcode:connect-github",
  /** Renderer → Main: Disconnect from GitHub CLI */
  DisconnectGitHub: "pixcode:disconnect-github",
  /** Main → Renderer: GitHub connection status change (does not carry token) */
  GitHubConnectionStatusChanged: "pixcode:github-connection-status-changed",
  /** Renderer to Main: read the GitLab CLI connection state (never carries a token) */
  GetGitLabConnectionStatus: "pixcode:get-gitlab-connection-status",
  /** Renderer to Main: connect GitLab through GitLab CLI web authorization */
  ConnectGitLab: "pixcode:connect-gitlab",
  /** Renderer to Main: disconnect the GitLab CLI connection */
  DisconnectGitLab: "pixcode:disconnect-gitlab",
  /** Main to Renderer: GitLab connection state changed (never carries a token) */
  GitLabConnectionStatusChanged: "pixcode:gitlab-connection-status-changed",
  /** Release the remote session in the current window */
  DisposeRemoteSession: "pixcode:dispose-remote-session",
  /** Renderer → Main: Check whether the local Docker daemon is available */
  IsDockerAvailable: "pixcode:is-docker-available",
  /** Renderer → Main: List WSL distributions available on this machine */
  ListWSLDistros: "pixcode:list-wsl-distros",
  /** Renderer → Main: List currently connectable Docker containers */
  ListDockerContainers: "pixcode:list-docker-containers",
  /** Renderer → Main: Lists aliases in SSH config that can be used to quickly fill in forms */
  ListSSHConfigAliases: "pixcode:list-ssh-config-aliases",
  /** Renderer → Main: Load CLI MCP configuration from user directory */
  LoadMcpFromUserDirectory: "pixcode:load-mcp-from-user-directory",
  /** Renderer → Main: Save CLI MCP configuration to user directory */
  SaveMcpToUserDirectory: "pixcode:save-mcp-to-user-directory",
  /** Renderer → Main: Query the "close resident tray" capability (Linux grayed out; spec: docs/desktop/linux-close-to-tray.md) */
  GetCloseToTrayCapability: "pixcode:get-close-to-tray-capability",
  /** Renderer logs are forwarded to the main process for unified storage */
  Log: "pixcode:log",
  /** Renderer → Main: Synchronize the workspace paths of all tabs in the current window */
  SyncWindowTabs: "pixcode:sync-window-tabs",
  /** Renderer → Main: Synchronize the current window to the workspace that can be switched by web remote control */
  SyncWebRemoteControlWorkspaces: "pixcode:sync-web-remote-control-workspaces",
  /** Main → Renderer: The mobile phone requests to reconnect to the remote workspace in the current window */
  WebRemoteControlReconnectWorkspace: "pixcode:web-remote-control-reconnect-workspace",
  /** Main → Renderer: The mobile phone requests a pinned/archived task or a new local project, and the Renderer is executed according to the same path in the sidebar. */
  WebRemoteControlRendererAction: "pixcode:web-remote-control-renderer-action",
  /** Renderer → Main: Synchronize the number of unread tasks in the current window */
  SyncWindowUnreadCount: "pixcode:sync-window-unread-count",
  /** Renderer → Main: The active task of the current window only updates the temporary focus mapping of Main. */
  SyncActiveTaskSession: "pixcode:sync-active-task-session",
  /** Renderer → Main: Synchronize the application settings that the main process needs to be aware of in real time */
  SyncAppSettings: "pixcode:sync-app-settings",
  /** Renderer → Main: shortcut key to set the page recording status switch; true = main temporarily removes the configurable menu accelerator */
  SetShortcutRecordingActive: "pixcode:set-shortcut-recording-active",
  /** Main → Renderer: Focus on the tab of the specified workspace path */
  FocusTab: "pixcode:focus-tab",
  /** Main → Renderer: Menu triggers new tab */
  NewTab: "pixcode:new-tab",
  /** Main → Renderer: Menu or shortcut key request to close the current context */
  CloseActiveContextRequest: "pixcode:close-active-context-request",
  /** Main → Renderer: Built-in webview requests to open a new browser tab */
  OpenBrowserUrl: "pixcode:open-browser-url",
  /** Main → Renderer: Built-in browser web page permission/screen sharing source/device selection pop-up request */
  EmbeddedBrowserPermissionPrompt: "pixcode:embedded-browser-permission-prompt",
  /** Renderer → Main: User’s decision callback for the built-in browser permission pop-up window */
  EmbeddedBrowserPermissionResolve: "pixcode:embedded-browser-permission-resolve",
  /** Main → Renderer: The agent uses the browser command for the first time to create a controlled view and notifies the renderer to automatically open the browser-use tab. */
  BrowserViewReady: "pixcode:browser-view-ready",
  /** Main → Renderer: The agent is operating a browser-use tab, and the renderer temporarily displays the status icon. */
  BrowserViewOperation: "pixcode:browser-view-operation",
  /** Main → Renderer: browser visibility capability Show/hide IAB right panel */
  BrowserViewVisibility: "pixcode:browser-view-visibility",
  /** Main → Renderer: Agent sets/resets the target tab viewport */
  BrowserViewViewportChanged: "pixcode:browser-view-viewport-changed",
  /** Main → Renderer: Request the owner renderer to prepare the background guest composite surface before taking a screenshot. */
  BrowserViewScreenshotSurfacePrepare: "pixcode:browser-view-screenshot-surface-prepare",
  /** Renderer → Main: The viewport of two consecutive animation frames of the target guest has been stabilized. */
  BrowserViewScreenshotSurfaceReady: "pixcode:browser-view-screenshot-surface-ready",
  /** Main → Renderer: The screenshot ends or the preparation fails, and the temporary background composition layer is released. */
  BrowserViewScreenshotSurfaceRelease: "pixcode:browser-view-screenshot-surface-release",
  /** Main → Renderer: After the agent close command detach the controlled guest, notify the renderer to uninstall the corresponding tab */
  BrowserViewCloseTab: "pixcode:browser-view-close-tab",
  /** Main → Renderer: Uninstall the guest when budget is eliminated, but keep the logical tab shell. */
  BrowserViewSuspend: "pixcode:browser-view-suspend",
  /** Main → Renderer: Remount guest for suspended shell. */
  BrowserViewRestore: "pixcode:browser-view-restore",
  /** Main → Renderer: The menu triggers a new task */
  NewTask: "pixcode:new-task",
  /** Main → Renderer: Menu triggers opening of workspace */
  OpenWorkspace: "pixcode:open-workspace",
  /** Main → Renderer: deep link directly opens the specified local workspace directory */
  OpenWorkspacePath: "pixcode:open-workspace-path",
  /** Main → Renderer: Open the built-in feedback dialog box */
  OpenFeedbackDialog: "pixcode:open-feedback-dialog",
  /** Main → Renderer: Open my ticket panel */
  OpenTicketsPanel: "pixcode:open-tickets-panel",
  /** Main → Renderer: Window full screen status change */
  WindowFullscreenChanged: "pixcode:window-fullscreen-changed",
  /** Renderer → Main: Read the current window fullscreen state when a renderer subscribes */
  GetWindowFullscreen: "pixcode:get-window-fullscreen",
  /** Renderer → Main: Read the window maximized status and the system’s native rounded corner capabilities */
  GetDesktopWindowChromeState: "pixcode:get-desktop-window-chrome-state",
  /** Main → Renderer: Changes in window maximized state and system native rounding capabilities */
  DesktopWindowChromeStateChanged: "pixcode:desktop-window-chrome-state-changed",
  /** Main → Renderer: native window control area safety margin change */
  WindowControlsOverlayChanged: "pixcode:window-controls-overlay-changed",
  /** Preload → Main: preload has synchronously read the safe margin of the current window control area */
  WindowControlsOverlayReady: "pixcode:window-controls-overlay-ready",
  /** Obtain resource manager snapshot (CPU/memory, classified by basic services, built-in plug-ins, community plug-ins) */
  GetResourceUsageSnapshot: "pixcode:get-resource-usage-snapshot",
  SetResourceUsageSamplingActive: "pixcode:set-resource-usage-sampling-active",
  GetNetworkCaptureSnapshot: "pixcode:get-network-capture-snapshot",
  ClearNetworkCapture: "pixcode:clear-network-capture",
  /** Open the explorer window (triggered by other windows) */
  OpenResourceManager: "pixcode:open-resource-manager",
  /** Resource manager "Storage" tab: Start scanning local .pixcode occupancy (main holds StorageService, Worker thread traverses) */
  StorageStartScan: "pixcode:storage-start-scan",
  /** Explorer "Storage" tab: Cancel scan */
  StorageCancelScan: "pixcode:storage-cancel-scan",
  /** Resource Manager "Storage" tab: Read the latest snapshot */
  StorageGetSnapshot: "pixcode:storage-get-snapshot",
  /** Explorer "Storage" tab: Clean up by category */
  StorageClean: "pixcode:storage-clean",
  /** Resource Manager "Storage" tab: Locate the path within the data root in the system file manager */
  StorageRevealPath: "pixcode:storage-reveal-path",
  /** Main → Resource Manager renderer: Scan progress snapshot push */
  StorageScanProgress: "pixcode:storage-scan-progress",
  /** Renderer → Main: Open external URL (for OAuth jump browser) */
  OpenExternal: "pixcode:open-external",
  /** Renderer → Main: Query whether there is an available user community entrance in the current language */
  CanOpenCommunity: "pixcode:can-open-community",
  /** Renderer → Main: Open path in system file manager */
  OpenInFileManager: "pixcode:open-in-file-manager",
  /** Renderer → Main: Use the system default application to open local files */
  OpenExternalFile: "pixcode:open-external-file",
  /** Renderer → Main: Turn on PixCode Computer Use permission boot */
  OpenCuaPermissionOnboarding: "pixcode:open-cua-permission-onboarding",
  /** Renderer → Main: Cancel a permission boot initiated by the current renderer participant */
  CancelCuaPermissionOnboarding: "pixcode:cancel-cua-permission-onboarding",
  /**
   * Renderer → Main: Warm up and cache the verified Helper path + bundle fingerprint.
   * Must be called when dragging the floating window to mount - no asynchronous I/O is allowed in the dragstart link.
   */
  PrepareCuaHelperPermissionDrag: "pixcode:prepare-cua-helper-permission-drag",
  /** Renderer → Main: Drag the verified Helper.app to the macOS permission list synchronously */
  StartCuaHelperPermissionDrag: "pixcode:start-cua-helper-permission-drag",
  /**
   * Renderer → Main: The drag gesture ends.
   * After dragging, the authorization is complete, and the floating window should give way (the user must look at the settings page and system restart prompt at this time). Must wait for dragend instead
   * Close the window in dragstart: startDrag just hands the drag session to the OS, non-blocking, drag source
   * Disappearing immediately may interrupt an ongoing drag.
   */
  NotifyCuaHelperPermissionDragEnded: "pixcode:notify-cua-helper-permission-drag-ended",
  /** Renderer → Main: Report OAuth state for deep link routing */
  OAuthRegisterState: "pixcode:oauth-register-state",
  /** Main → Renderer: forward deep link URL */
  OAuthCallback: "pixcode:oauth-callback",
  /** Main → Renderer: forward payment deep link URL */
  PaymentCallback: "pixcode:payment-callback",
  /** Main → Renderer: The external sharing page requests the import of share code. */
  ShareImport: "pixcode:share-import",
  /** Renderer → Main: The OAuth callback has been processed and the post-start process can be continued. */
  OAuthCallbackHandled: "pixcode:oauth-callback-handled",
  /** Renderer → Main: renderer is ready to receive cached deep links */
  RendererReady: "pixcode:renderer-ready",
  /** Renderer → Main: Synchronize the telemetry context of the current renderer */
  SyncTelemetryContext: "pixcode:sync-telemetry-context",
  /** Renderer → Main: Report business events through the unified telemetry layer */
  ReportTelemetryEvent: "pixcode:report-telemetry-event",
  /** Renderer → Main: Report ARMS custom events */
  ReportArmsCustomEvent: "pixcode:report-arms-custom-event",
  /** Renderer → Main: Read Renderer user operation Trace grayscale configuration. */
  GetRendererActionTraceConfig: "pixcode:get-renderer-action-trace-config",
  /** Main → Renderer: Renderer user operation Trace grayscale configuration changes. */
  RendererActionTraceConfigChanged: "pixcode:renderer-action-trace-config-changed",
  /** Renderer → Main: Send the completed ui_action batch. */
  ReportRendererActionTraceBatch: "pixcode:report-renderer-action-trace-batch",
  /** Renderer → Main: Heap readings of the main window renderer every 60 seconds, one-way send, no receipt required. */
  ReportRendererHeapSample: "pixcode:report-renderer-heap-sample",
  ReportLocalTtftBatch: "pixcode:report-local-ttft-batch",
  /** E2E preload → Main: Read the memory ring of the final parameters of sendCustom. */
  ReadFinalArmsCustomEventsE2E: "pixcode:e2e:read-final-arms-custom-events",
  /** E2E preload → Main: Clear the memory ring of the final parameters of sendCustom. */
  ClearFinalArmsCustomEventsE2E: "pixcode:e2e:clear-final-arms-custom-events",
  /** E2E preload → Main: Configure real network suppression only for the target event name. */
  ConfigureFinalArmsCustomEventsE2E: "pixcode:e2e:configure-final-arms-custom-events",
  /** Renderer → Main: trigger system notification of task completion/failure */
  ShowTaskNotification: "pixcode:show-task-notification",
  /** Main → Preload: Notify the renderer to play the task notification sound */
  TaskNotificationSound: "pixcode:task-notification-sound",
  /** Main → Preload: The user clicks on the system notification and carries the taskId to let the renderer jump to the corresponding task. */
  TaskNotificationClick: "pixcode:task-notification-click",
  /** Renderer → Main: Play extended system notifications and return results (§18.1 H8) */
  ShowExtensionNotification: "pixcode:show-extension-notification",
  /** Main → Preload: The user clicks on the extension notification, carrying the plug-in id and the view to be opened. */
  ExtensionNotificationClick: "pixcode:extension-notification-click",
  /** Renderer → Main: Export logs (package ~/.pixcode/v2 and external agent logs into zip and display in Finder) */
  ExportLogs: "pixcode:export-logs",
  /** Renderer → Main: capture the current window as a feedback attachment */
  CaptureWindowScreenshot: "pixcode:capture-window-screenshot",
  /**
   * Renderer → Main: `<webview>` guest dom-ready and then report webContentsId,
   * main uses BrowserGuestManager to attach the guest (fire-and-forget). CDP-on-guest pivot.
   */
  BrowserViewAttachGuest: "pixcode:browser-view-attach-guest",
  /** The trusted host initiates navigation; main converts local HTML into a preview address with directory boundaries. */
  BrowserViewLoadUrl: "pixcode:browser-view-load-url",
  /** Renderer → Main: Actively disconnect the old guest's CDP before rebuilding `<webview>`. */
  BrowserViewDownloadStarted: "pixcode:browser-view-download-started",
  BrowserViewDetachGuest: "pixcode:browser-view-detach-guest",
  /** Renderer → Main: The user explicitly closes the Browser tab. */
  BrowserViewCloseTabFromRenderer: "pixcode:browser-view-close-tab-from-renderer",
  /** Renderer → Main: Report Browser tab residency/display facts. */
  BrowserViewReportResidency: "pixcode:browser-view-report-residency",
  /** Renderer → Main: After the draft is released, upgrade the owner of the draft human tab to a new session. */
  BrowserViewPromoteDraftTabs: "pixcode:browser-view-promote-draft-tabs",
  /** Renderer → Main: The guest of the specified generation has been uninstalled. */
  BrowserViewSuspendReady: "pixcode:browser-view-suspend-ready",
  /** Renderer → Main: The user accesses the suspended tab and requests recovery. */
  BrowserViewEnsureResident: "pixcode:browser-view-ensure-resident",
  /** Renderer → Main: Read the persistent logical shells of workspace/task. */
  BrowserViewRestoreTabs: "pixcode:browser-view-restore-tabs",
  /** Renderer → Main: Free size drag/switch writeback target guest viewport */
  BrowserViewUpdateViewport: "pixcode:browser-view-update-viewport",
  /** Embedded Browser preload → Main: Synchronously request the trusted system box before creating the native Dialog on the web page. */
  EmbeddedBrowserJavaScriptDialog: "pixcode:embedded-browser-javascript-dialog",
  /** Renderer → Main: Import automatically discovered native Chrome Profile data into the built-in browser partition in one go. */
  ImportChromeBrowserData: "pixcode:import-chrome-browser-data",
  /** Renderer → Main: Clean the built-in browser cache or all site data. */
  ClearEmbeddedBrowserData: "pixcode:clear-embedded-browser-data",
  /** Renderer → Main: Read the built-in browser site permission record (settings page "Website Permissions") */
  GetEmbeddedBrowserSitePermissions: "pixcode:get-embedded-browser-site-permissions",
  /** Renderer → Main: Modify/delete single site permissions (state="ask" means delete) */
  SetEmbeddedBrowserSitePermission: "pixcode:set-embedded-browser-site-permission",
  /** Renderer → Main: Clear all site permission records */
  ClearEmbeddedBrowserSitePermissions: "pixcode:clear-embedded-browser-site-permissions",
  /** Renderer → Main: Reset all permission records of a single site (site permission settings tab "Reset") */
  ResetEmbeddedBrowserSitePermission: "pixcode:reset-embedded-browser-site-permission",
  /** Main → Renderer: Notify that a new version has been downloaded and you can restart the installation */
  UpdateReady: "pixcode:update-ready",
  /** Main → Renderer: Result feedback after the user manually clicks "Check for Updates" (for toast) */
  UpdateCheckResult: "pixcode:update-check-result",
  /** Main → Renderer: Automatically update continuous state changes (for menu UI) */
  UpdateStateChanged: "pixcode:update-state-changed",
  /** Renderer → Main: Actively obtain the current automatic update status (compensate for event loss when the menu is opened) */
  GetUpdateState: "pixcode:get-update-state",
  /** Renderer → Main: Start downloading currently discovered automatic updates */
  DownloadUpdate: "pixcode:download-update",
  /** Renderer → Main: Cancel the automatic update currently being downloaded */
  CancelUpdateDownload: "pixcode:cancel-update-download",
  /** Renderer → Main: Open an independent automatic update window */
  OpenUpdateStatusWindow: "pixcode:open-update-status-window",
  /** Renderer → Main: Read automatic update preferences */
  GetAutoUpdatePreferences: "pixcode:get-auto-update-preferences",
  /** Renderer → Main: Write the "Automatically download and install updates" preference */
  SetAutoDownloadAndInstallUpdates: "pixcode:set-auto-download-and-install-updates",
  /** Renderer → Main: Query the number of running sessions on the desktop */
  GetDesktopSessionActivity: "pixcode:get-desktop-session-activity",
  /** Renderer → Main: Read the zoom level of the current window page */
  GetDesktopZoomLevel: "pixcode:get-desktop-zoom-level",
  /** Main → Renderer: Change of zoom level of current window page */
  DesktopZoomLevelChanged: "pixcode:desktop-zoom-level-changed",
  /** Renderer → Main: Read the development status stdio tap proxy switch status */
  GetPixCodeStdioTapDevState: "pixcode:get-pixcode-stdio-tap-dev-state",
  /** Main → Renderer: local setting.json has been updated by the main process */
  SettingsChanged: "pixcode:settings-changed",
  /** Main → Renderer: The application language has been switched */
  ApplicationLocaleChanged: "pixcode:application-locale-changed",
  /** Renderer → Main: Read the host system language */
  GetSystemLocale: "pixcode:get-system-locale",
  /** Main → Renderer: Update the version description after installation */
  PostUpdateReleaseNotes: "pixcode:post-update-release-notes",
  /** Renderer → Main: Confirm that the release notes have been read */
  AcknowledgePostUpdateReleaseNotes: "pixcode:ack-post-update-release-notes",
  /** Renderer → Main: Skip the currently discovered automatically updated version */
  SkipUpdateVersion: "pixcode:skip-update-version",
  /** Renderer → Main: User confirms restarting to install updates */
  QuitAndInstallUpdate: "pixcode:quit-and-install-update",
  /** Renderer → Main: Get the list of editors/terminals installed in the system (including icons) */
  GetInstalledEditors: "pixcode:get-installed-editors",
  GetFileApplications: "pixcode:get-file-applications",
  OpenFileWithApplication: "pixcode:open-file-with-application",
  /** Renderer → Main: Get the system application icon by bundle id */
  GetApplicationIcon: "pixcode:get-application-icon",
  /** Renderer → Main: Open the path with the specified editor */
  OpenInEditor: "pixcode:open-in-editor",
  /** Renderer → Main: Execute desktop window level commands */
  ExecuteDesktopCommand: "pixcode:execute-desktop-command",
  /** Renderer → Main: synchronize application menu language, used to rebuild native menu */
  SetApplicationLocale: "pixcode:set-application-locale",
  /** Renderer → Main: Save the Agent reply language (clear the empty string); Main writes the disk and pushes it to each window Host */
  SetReplyLanguage: "pixcode:set-reply-language",
  /** Renderer → Main: Synchronize the light and dark colors of the title bar, used for native window control button color matching */
  SetTitleBarTheme: "pixcode:set-title-bar-theme",
  /** Renderer → Main: Migrate legacy Common MCP configuration */
  MigrateLegacyCommonMcp: "pixcode:migrate-legacy-common-mcp",
  /** Renderer → Main: Get the stable identifier of the current device (deviceMid) */
  GetDeviceId: "pixcode:get-device-id",
} as const;

export type PlatformChannelName = (typeof PlatformChannels)[keyof typeof PlatformChannels];

// ============================================================================
// Built-in WebView channel - fixed guest preload ↔ embedder renderer
// ============================================================================

/** The `sendToHost` / `ipc-message` channel of Electron `<webview>` does not go through the main process. */
export const EmbeddedBrowserWebviewChannels = {
  /** When the Guest cannot continue to consume scrolling in a certain direction, transfer the two-dimensional delta to the free-size canvas. */
  WheelBoundary: "pixcode:embedded-browser-wheel-boundary",
  /**
   * Page events during design runtime (docs/browser-use/2026-11-03-browser-design-mode-spec.md): Page main world
   * `window.postMessage` is an envelope with namespace. After preload verification, the `events` array is transferred to the host.
   */
  DesignEvents: "pixcode:embedded-browser-design-events",
  /**
   * Press Cmd/Ctrl + Z (Shift is redo) on the page, and the current target of the key is not an editable element: preload isolates the world and only recognizes isTrusted keys.
   * The page script cannot send this message, so the design tool undoes/redoes the source code and writes it back accordingly.
   */
  DesignUndoShortcut: "pixcode:embedded-browser-design-undo-shortcut",
} as const;

/** Design runtime postMessage envelope: `{ [messageKey]: 1, events: unknown[] }`; messages that exceed the upper limit (UTF-8 bytes) after events serialization are directly discarded by preload. */
export const EMBEDDED_BROWSER_DESIGN_BRIDGE = {
  messageKey: "__pixcodeDesign",
  maxMessageBytes: 256 * 1024,
} as const;

export interface EmbeddedBrowserWheelBoundaryPayload {
  deltaX: number;
  deltaY: number;
}

// ============================================================================
// Coding Plan WebView channel ——Official website preload ↔ App renderer
// ============================================================================

/**
 * `sendToHost` / `ipc-message` channel for Electron `<webview>` (partition=persist:pixcode-coding-plan).
 * The official web page is called through window.pixcodeBridge injected by preload, without going through the main process.
 */
export const CodingPlanWebviewChannels = {
  /** After successful purchase on the official website, the app will be notified to refresh the entitlements and close the webview. */
  PurchaseComplete: "pixcode:coding-plan-purchase-complete",
} as const;

/**
 * Main → guest preload channel for plugin UI sandbox guest (partition=plugin-sandbox:<id>).
 * preload only forwards the MessagePort group to the trusted shell via window.postMessage and does not expose any contextBridge API.
 */
export const PluginSandboxChannels = {
  /** main → guest: { sandboxId, initId, names } + port1[], the shell establishes the host port accordingly */
  Init: "pixcode:plugin-sandbox-init",
} as const;

/** Return payload after purchase is completed. The provider is isomorphic to the official website CodingPlanProvider / auth-ready event detail.provider. */
export interface CodingPlanPurchaseCompletePayload {
  provider: string;
  /** The client timestamp is used for deduplication/logging on the App side and does not participate in the judgment. */
  timestamp: number;
}

/**
 * The value of window.__pixcodeLang__ on the official website is consistent with the Locale of App IntlProvider.
 * When the App locale changes, rewrite this variable through executeJavaScript and dispatch the lang-change event.
 */
export type CodingPlanWebviewLocale = "zh-CN" | "en-US";

/**
 * Official web page lang-change event detail. App is dispatched in main world using executeJavaScript
 * `pixcode-coding-plan-lang-change` CustomEvent, website side (pixcodeBridge.onLangChange or
 * Switch copy after subscribing directly (window.addEventListener).
 */
export interface CodingPlanWebviewLangChangeDetail {
  locale: CodingPlanWebviewLocale;
}

// ============================================================================
// Internal transport channel - frame level communication
// ============================================================================
/** Internal transmission channel. Used for framework-level communication such as MessagePort forwarding. */
export const InternalChannels = {
  DatabaseStartupState: "pixcode:database-startup-state",
  DatabaseStartupControl: "pixcode:database-startup-control",
  /** main → renderer forwards MessagePort (via webContents.postMessage) */
  ServicePort: "pixcode:service-port",
  /** main → renderer forwards the scoped MessagePort of the window Host */
  ScopedServicePort: "pixcode:scoped-service-port",
  /** renderer → main: scoped MessagePort is registered and can safely switch attachments */
  ScopedServicePortReady: "pixcode:scoped-service-port-ready",
  /** main → renderer: When ready ACK arrives, the route no longer exists, and the window releases the registration of this attachment. */
  ScopedServicePortReleased: "pixcode:scoped-service-port-released",
  /** main → renderer: dedicated MessagePort for online Source configuration */
  SourceSettingsServicePort: "pixcode:source-settings-service-port",
  /** preload → renderer: The main process has confirmed the system notification display, and the renderer can play the prompt sound */
  TaskNotificationSound: "pixcode:task-notification-sound",
  /** main → host renderer: MessagePort group (port2[]) of the plug-in UI sandbox, payload { sandboxId, initId, names } */
  PluginSandboxPorts: "pixcode:plugin-sandbox-ports",
} as const;

/** @deprecated `/ws` This header has been ignored; constants are reserved for compatibility with older clients only. */
export const PIXCODE_RPC_CLIENT_MODE_HEADER = "x-pixcode-rpc-client-mode";
/** Desktop first undergoes a protected HTTP endpoint request, and then consumes it once during the `/ws/host` handshake. */
export const PIXCODE_RPC_HOST_CAPABILITY_HEADER = "x-pixcode-rpc-host-capability";

// ============================================================================
// Inter-process message type - postMessage between main ↔ host process
// ============================================================================

/** main → initialization message type of host process */
export const HostMessageTypes = {
  /** Main → Host: Only the bound private channel returns the encryption and decryption results, excluding the system master key. */
  CredentialCipherResult: "credential-cipher-result",
  /** Main → Host: The system key registration result when the data storage path is switched, only contains controlled error codes. */
  CredentialKeyShareResult: "credential-key-share-result",
  /** main → Host: Prepare the mobile phone project directory and only reuse the online physical source. */
  PrepareProjectWorkspace: "prepare-project-workspace",
  DatabaseStartupControl: "database-startup-control",
  /** Initialize local service */
  InitLocal: "init-local",
  /** main → window Host: Establish a remote logical session in the current window */
  ConnectRemoteWorkspace: "connect-remote-workspace",
  /** main → window Host: Cancel the unfinished remote connection */
  CancelRemoteWorkspaceConnect: "cancel-remote-workspace-connect",
  /** main → window Host: Bind the canonical workspace identity to the logical session */
  BindRemoteWorkspaceContext: "bind-remote-workspace-context",
  /** main → window Host: Cancel the timed-out workspace bind */
  CancelRemoteWorkspaceBind: "cancel-remote-workspace-bind",
  /** main → window Host: Release a remote logical session */
  DisposeRemoteWorkspaceSession: "dispose-remote-workspace-session",
  /** main → host: Reuse existing services and expose services to the new RPC MessagePort */
  SetTerminalOwner: "set-terminal-owner",
  AttachServicePort: "attach-service-port",
  /** main → host: Exactly release an RPC MessagePort attachment */
  DetachServicePort: "detach-service-port",
  /** Close the window and clean up resources */
  Dispose: "dispose",
  /**Broadcast message relay */
  Broadcast: "broadcast",
  /** main → host: cross-window atomic claim result */
  BroadcastClaimResult: "broadcast-claim-result",
  /** main → host:task realtime invalidation delivery */
  TaskRealtimeDeliver: "task-realtime-deliver",
  /** main → host:task run lease acquire result */
  TaskRunLeaseResult: "task-run-lease-result",
  /** main → host:deliver owner-only task command */
  TaskOwnerCommandDeliver: "task-owner-command-deliver",
  /** main → host:deliver owner command result to requester */
  TaskOwnerCommandResult: "task-owner-command-result",
  /** main → host: Deliver the session message to the target session managed by the host */
  SessionMessageDeliver: "session-message-deliver",
  /** main → host: Write the session message delivery result back to the source session */
  SessionMessageDeliveryResult: "session-message-delivery-result",
  /** main → host: Feedback log archive creation results */
  FeedbackLogArchiveResult: "feedback-log-archive-result",
  /** main → host: Scheduled tasks are dispatched to the point; cron reuses targetTaskId in the session, and the session is created only for historical unbound tasks. */
  CronRun: "cron-run",
  /** main → host: dispatch tasks during idle time; first run createTask to create a new session, and continue with conversationId/sessionId resume */
  OffPeakRun: "off-peak-run",
  /** main → host: browser-use command execution result (reposted after CDP execution, associated by requestId) */
  BrowserExecuteResult: "browser-execute-result",
  /** main → host: local video canonical path authorization result */
  LocalMediaPreviewPathAuthorizeResult: "local-media-preview-path-authorize-result",
  /** main → host: Plugin UI sandbox registration result (PluginSandboxRegisterResultPayload) */
  PluginSandboxRegisterResult: "plugin-sandbox-register-result",
  /** Main → Host: The producer focus fact derived from the global front-end PixCode window. */
  CuaPipFocusChanged: "cua-pip-focus-changed",
  /** main → host: Require Host to read local Source and specify Remote Environment simultaneously. */
  ProviderProvisioningExecute: "provider-provisioning-execute",
  /** main → host: Data synchronization page read/retry Provisioning lane result. */
  ProviderProvisioningLaneResult: "provider-provisioning-lane-result",
  /** main → host: The resource manager requests Host to sample the CPU and memory of its descendant processes (Agent/MCP/Terminal) */
  ResourceUsageSnapshotRequest: "resource-usage-snapshot-request",
  ResourceUsageSnapshotCancel: "resource-usage-snapshot-cancel",
  NetworkCapture: "network-capture",
  /** main → host: Main's real-time interface language change (Host is used for X-Client-Language of PixCode endpoint) */
  ApplicationLocaleChanged: "application-locale-changed",
  /** main → host: Agent replies to language changes (Host memory holds, responds to CLI's session/readReplyLanguage) */
  ReplyLanguageChanged: "reply-language-changed",
} as const;

/** Feedback message type of host process → main process */
export const HostResponseTypes = {
  /** Host → Main: Encrypt and decrypt the credential directory bound to this Host. */
  CredentialCipherRequest: "credential-cipher-request",
  /**
   * Host → Main: After switching the data storage path, request Main to register the system key of the current binding directory to the target data root.
   * Only the target data root is transmitted, and Main derives the credential path by itself; the key is not read, and the encryption and decryption of the target directory are not enabled.
   */
  CredentialKeyShareRequest: "credential-key-share-request",
  /** Host → main: The admitted directory and scope, main does not explain the project business. */
  ProjectWorkspacePrepared: "project-workspace-prepared",
  DatabaseStartupState: "database-startup-state",
  /** window Host → main: report remote connection process log according to requestId */
  RemoteWorkspaceConnectionLog: "remote-workspace-connection-log",
  /** window Host → main: remote logical session has been established */
  RemoteWorkspaceConnected: "remote-workspace-connected",
  /** window Host → main: workspace canonical preparation is complete, new attachment can be safely created */
  RemoteWorkspaceContextBound: "remote-workspace-context-bound",
  /** window Host → main: workspace canonical preparation failed */
  RemoteWorkspaceContextBindFailed: "remote-workspace-context-bind-failed",
  /** window Host → main: Source transport logical session has been replaced after reconnection */
  RemoteWorkspaceReconnected: "remote-workspace-reconnected",
  /** window Host → main: Remote logical session establishment failed */
  RemoteWorkspaceConnectFailed: "remote-workspace-connect-failed",
  /** window Host → main: The connected remote logical session is closed */
  RemoteWorkspaceClosed: "remote-workspace-closed",
  /** Host process log reporting */
  Log: "log",
  /** Launch a new agent sub-process in the host */
  AgentProcessSpawned: "agent-process-spawned",
  /** The agent runtime in the host performs access control through the model for the first time */
  AgentProcessReady: "agent-process-ready",
  /** The agent subprocess in the host exits */
  AgentProcessExited: "agent-process-exited",
  /** The agent subprocess in the host failed to start. */
  AgentProcessError: "agent-process-error",
  AgentProcessException: "agent-process-exception",
  /** host → main: CPU/RSS self-sampled within the CLI process */
  AgentResourceSample: "agent-resource-sample",
  /** host → main: The CPU/RSS/heap collected by the Host process itself every 60 seconds (the heap source of the resource telemetry host role) */
  HostResourceSample: "host-resource-sample",
  /** host → main: MCP process life cycle and memory telemetry in CLI */
  McpTelemetry: "mcp-telemetry",
  McpResourceSamples: "mcp-resource-samples",
  ToolExecResource: "tool-exec-resource",
  /** Automatically report a new Session after the Host enters accepted for the first time. */
  SessionCreateTelemetry: "session-create-telemetry",
  RemoteConversationTelemetry: "remote-conversation-telemetry",
  PluginTelemetry: "plugin-telemetry",
  /** host → main: Resource manager sampling results (associated by requestId) */
  ResourceUsageSnapshotResult: "resource-usage-snapshot-result",
  NetworkCaptureBatch: "network-capture-batch",
  /** Changes in the number of agent sessions currently executing prompt in the host */
  AgentRunningTaskCountChanged: "agent-running-task-count-changed",
  /** Changes in matters within the host that prevent exit (such as the worktree being created) */
  QuitBlockersChanged: "quit-blockers-changed",
  /** The number of tasks that are currently not terminal in the specified workspace in the host changes. */
  WorkspaceRunningTaskCountChanged: "workspace-running-task-count-changed",
  /** host → main: Operation prompt status of Windows desktop-local CUA turn */
  CuaOperationState: "cua-operation-state",
  /** host → main: workspace generation is now safe to attach */
  RemoteWorkspaceAcquired: "remote-workspace-acquired",
  /** Broadcast message */
  Broadcast: "broadcast",
  /** host → main: Apply for a cross-window atomic claim */
  BroadcastClaimRequest: "broadcast-claim-request",
  /** host → main: Submit temporary claim reservation to permanent claim */
  BroadcastClaimCommit: "broadcast-claim-commit",
  /** host → main: Release unsubmitted claim reservation according to token */
  BroadcastClaimRelease: "broadcast-claim-release",
  /** host → main: publish task realtime invalidation */
  TaskRealtimePublish: "task-realtime-publish",
  /** host → main: publish task stream mirror op */
  TaskStreamOpPublish: "task-stream-op-publish",
  /** host → main: apply for task run lease */
  TaskRunLeaseAcquire: "task-run-lease-acquire",
  /** host → main: release task run lease */
  TaskRunLeaseRelease: "task-run-lease-release",
  /** host → main: observer requests owner to execute task command */
  TaskOwnerCommandRequest: "task-owner-command-request",
  /** host → main:owner return task command result */
  TaskOwnerCommandResult: "task-owner-command-result",
  /** host → main: Agent requests to send a message to another session */
  SessionMessageSendRequested: "session-message-send-requested",
  /** host → main: declares that a PixCode Agent session currently belongs to the host */
  SessionRouteAnnounce: "session-route-announce",
  /** host → main: The target host completes local session message delivery */
  SessionMessageDeliverResult: "session-message-deliver-result",
  /** host → main: Request main to reuse the export log logic to create a feedback log archive */
  FeedbackLogArchiveRequest: "feedback-log-archive-request",
  /** host → main: Scheduled task dispatch results (successfully backfill taskId/sessionId, failure with transient/permanent) */
  CronRunResult: "cron-run-result",
  /** host → main: idle time task dispatch result (successful backfill conversationId/sessionId, failure with transient/permanent) */
  OffPeakRunResult: "off-peak-run-result",
  /** host → main: manual run has been dropped into the library, please wake up the scheduler immediately to claim and distribute it. */
  CronSchedulerWakeRequest: "cron-scheduler-wake-request",
  /** host → main: The task is turned into schedulable during idle time. Please wake up the scheduler immediately to claim and distribute it (independent of the cron message) */
  OffPeakSchedulerWakeRequest: "off-peak-scheduler-wake-request",
  /** host → main: execute a browser-use command (main is executed with WebContentsView+CDP, associated by requestId) */
  BrowserExecuteRequest: "browser-execute-request",
  /** host → main: Request the local video path that has been accurately verified by the authorization agent. */
  LocalMediaPreviewPathAuthorizeRequest: "local-media-preview-path-authorize-request",
  /** host → main: Register the verified plug-in UI HTML and CSP in exchange for the sandbox handle (PluginSandboxRegisterRequestPayload) */
  PluginSandboxRegisterRequest: "plugin-sandbox-register-request",
  /** host → main: RPC network telemetry batch (channel.command success rate/time consumption) */
  NetworkTelemetryBatch: "network-telemetry-batch",
  /** host → main: The local Provisioning Source is successfully persisted. */
  ProviderProvisioningSourceChanged: "provider-provisioning-source-changed",
  /** host → main: A Remote Environment synchronization execution is completed. */
  ProviderProvisioningExecutionResult: "provider-provisioning-execution-result",
  /** host → main: Data synchronization page reads or retries Provisioning lane by device. */
  ProviderProvisioningLaneRequest: "provider-provisioning-lane-request",
} as const;

// ============================================================================
// Platform channel type mapping - request/response type safety
// ============================================================================

/** Request/response type mapping for platform channels */
export interface PlatformChannelMap {
  [PlatformChannels.SelectDirectory]: {
    request: void;
    response: string | null;
  };
  [PlatformChannels.SelectDirectories]: {
    request: void;
    response: string[];
  };
  [PlatformChannels.SelectFile]: {
    request: void;
    response: string | null;
  };
  [PlatformChannels.SelectFiles]: {
    request: void;
    response: string[];
  };
  [PlatformChannels.CreateTempTextAttachment]: {
    request: CreateTempTextAttachmentRequest;
    response: CreateTempTextAttachmentResult;
  };
  [PlatformChannels.MaterializeWorkflowArtifactFile]: {
    request: MaterializeWorkflowArtifactFileRequest;
    response: MaterializeWorkflowArtifactFileResult;
  };
  [PlatformChannels.SaveFile]: {
    request: SaveFileRequest;
    response: SaveFileResult;
  };
  [PlatformChannels.PrintToPdf]: {
    request: void;
    response: PrintPageToPdfResult;
  };
  [PlatformChannels.MicrophoneAccess]: {
    request: void;
    response: MicrophoneAccessResult;
  };
  [PlatformChannels.ResetMicrophoneAccess]: {
    request: void;
    response: MicrophoneAccessResetResult;
  };
  [PlatformChannels.OpenMicrophoneSettings]: {
    request: MicrophoneSettingsTarget;
    response: boolean;
  };
  [PlatformChannels.CaptureBrowserGuestPage]: {
    request: CaptureBrowserGuestPageRequest;
    response: CaptureBrowserGuestPageResult;
  };
  [PlatformChannels.RemoteConnectionLog]: {
    request: {
      label: string;
      requestId?: string;
      sessionId?: string;
      level: "info" | "warn" | "error";
      source: string;
      message: string;
      timestamp: string;
    };
    response: void;
  };
  [PlatformChannels.RemoteSessionClosed]: {
    request: RemoteSessionClosedEvent;
    response: void;
  };
  [PlatformChannels.RemoteSessionReconnected]: {
    request: RemoteSessionReconnectedEvent;
    response: void;
  };
  [PlatformChannels.ActivateOrSetWorkspace]: {
    request: string;
    response: { activated: boolean };
  };
  [PlatformChannels.OpenWorkspacePath]: {
    request: string;
    response: void;
  };
  [PlatformChannels.ConnectRemote]: {
    request: ConnectRemoteRequest;
    response: {
      success: boolean;
      error?: string;
      reasonCode?: string;
      retryable?: boolean;
      sessionId?: string;
    };
  };
  [PlatformChannels.RequestSourceSettingsAttachment]: {
    request: { sourceServerId: string };
    response: { attachmentId: string };
  };
  [PlatformChannels.CancelPendingRemoteConnection]: {
    request: CancelPendingRemoteConnectionRequest;
    response: void;
  };
  [PlatformChannels.BindRemoteWorkspaceSessionContext]: {
    request: BindRemoteWorkspaceSessionContextRequest;
    response: import("./platform.js").BindRemoteWorkspaceSessionContextIpcResult;
  };
  [PlatformChannels.StartWebRemoteControl]: {
    request: WebRemoteControlContext;
    response: WebRemoteControlStartOperationResult;
  };
  [PlatformChannels.StopWebRemoteControl]: {
    request: void;
    response: void;
  };
  [PlatformChannels.WebRemoteControlAuthStateChanged]: {
    request: WebRemoteControlAuthStateChange;
    response: void;
  };
  [PlatformChannels.GetWebRemoteControlStatus]: {
    request: void;
    response: WebRemoteControlStatus;
  };
  [PlatformChannels.WebRemoteControlStatusChanged]: {
    request: WebRemoteControlStatus;
    response: void;
  };
  [PlatformChannels.GetGitHubConnectionStatus]: {
    request: void;
    response: GitHubConnectionStatus;
  };
  [PlatformChannels.ConnectGitHub]: {
    request: void;
    response: GitHubConnectionStatus;
  };
  [PlatformChannels.DisconnectGitHub]: {
    request: void;
    response: GitHubConnectionStatus;
  };
  [PlatformChannels.GitHubConnectionStatusChanged]: {
    request: GitHubConnectionStatus;
    response: void;
  };
  [PlatformChannels.GetGitLabConnectionStatus]: {
    request: void;
    response: GitLabConnectionStatus;
  };
  [PlatformChannels.ConnectGitLab]: {
    request: void;
    response: GitLabConnectionStatus;
  };
  [PlatformChannels.DisconnectGitLab]: {
    request: void;
    response: GitLabConnectionStatus;
  };
  [PlatformChannels.GitLabConnectionStatusChanged]: {
    request: GitLabConnectionStatus;
    response: void;
  };
  [PlatformChannels.DisposeRemoteSession]: {
    request: string;
    response: void;
  };
  [PlatformChannels.IsDockerAvailable]: {
    request: void;
    response: boolean;
  };
  [PlatformChannels.ListWSLDistros]: {
    request: void;
    response: WSLDistro[];
  };
  [PlatformChannels.ListDockerContainers]: {
    request: void;
    response: DockerContainerInfo[];
  };
  [PlatformChannels.ListSSHConfigAliases]: {
    request: void;
    response: SSHConfigAliasOption[];
  };
  [PlatformChannels.LoadMcpFromUserDirectory]: {
    request: LoadCliMcpFromUserDirectoryRequest;
    response: LoadCliMcpFromUserDirectoryResult;
  };
  [PlatformChannels.SaveMcpToUserDirectory]: {
    request: SaveCliMcpToUserDirectoryRequest;
    response: { success: boolean; error?: string };
  };
  [PlatformChannels.MigrateLegacyCommonMcp]: {
    request: MigrateLegacyCommonMcpRequest;
    response: MigrateLegacyCommonMcpResult;
  };
  [PlatformChannels.Log]: {
    request: { level: "info" | "warn" | "error"; args: unknown[] };
    response: void;
  };
  [PlatformChannels.SyncWebRemoteControlWorkspaces]: {
    request: WebRemoteControlWorkspaceTarget[];
    response: void;
  };
  [PlatformChannels.WebRemoteControlReconnectWorkspace]: {
    request: WebRemoteControlReconnectWorkspaceRequest;
    response: WebRemoteControlReconnectWorkspaceResult;
  };
  [PlatformChannels.WebRemoteControlRendererAction]: {
    request: WebRemoteControlRendererActionRequest;
    response: WebRemoteControlRendererActionResult;
  };
  [PlatformChannels.SyncWindowUnreadCount]: {
    request: number;
    response: void;
  };
  [PlatformChannels.SyncAppSettings]: {
    request: Partial<AppSettings>;
    response: void;
  };
  [PlatformChannels.GetResourceUsageSnapshot]: {
    request: void;
    response: ResourceUsageSnapshot;
  };
  [PlatformChannels.SetResourceUsageSamplingActive]: {
    request: boolean;
    response: void;
  };
  [PlatformChannels.StorageStartScan]: {
    request: void;
    response: { jobId: string };
  };
  [PlatformChannels.StorageCancelScan]: {
    request: string;
    response: void;
  };
  [PlatformChannels.StorageGetSnapshot]: {
    request: void;
    response: StorageUsageSnapshot | null;
  };
  [PlatformChannels.StorageClean]: {
    request: StorageCleanRequest;
    response: StorageCleanResult;
  };
  [PlatformChannels.StorageRevealPath]: {
    request: string;
    response: void;
  };
  [PlatformChannels.OpenExternal]: {
    request: string;
    response: void;
  };
  [PlatformChannels.OpenBrowserUrl]: {
    request: EmbeddedBrowserOpenUrlRequest;
    response: void;
  };
  [PlatformChannels.EmbeddedBrowserPermissionPrompt]: {
    request: EmbeddedBrowserPermissionPromptEvent;
    response: void;
  };
  [PlatformChannels.EmbeddedBrowserPermissionResolve]: {
    request: EmbeddedBrowserPermissionResolveRequest;
    response: void;
  };
  [PlatformChannels.GetEmbeddedBrowserSitePermissions]: {
    request: void;
    response: EmbeddedBrowserSitePermissionsSnapshot;
  };
  [PlatformChannels.SetEmbeddedBrowserSitePermission]: {
    request: EmbeddedBrowserSitePermissionUpdateRequest;
    response: EmbeddedBrowserSitePermissionsSnapshot;
  };
  [PlatformChannels.ClearEmbeddedBrowserSitePermissions]: {
    request: void;
    response: EmbeddedBrowserSitePermissionsSnapshot;
  };
  [PlatformChannels.ResetEmbeddedBrowserSitePermission]: {
    request: EmbeddedBrowserSitePermissionResetRequest;
    response: EmbeddedBrowserSitePermissionsSnapshot;
  };
  [PlatformChannels.BrowserViewDownloadStarted]: {
    request: { webContentsId: number; urls: string[] };
    response: void;
  };
  [PlatformChannels.BrowserViewReady]: {
    request: {
      workspaceKey: string;
      remoteSessionId?: string;
      sessionId: string;
      tabId: string;
      browserId: string;
      browserGeneration: number;
    };
    response: void;
  };
  [PlatformChannels.BrowserViewVisibility]: {
    request: {
      visible: boolean;
      workspaceKey: string;
      remoteSessionId: string | undefined;
      sessionId: string;
      tabId?: string;
      browserId: string;
      browserGeneration: number;
    };
    response: void;
  };
  [PlatformChannels.BrowserViewViewportChanged]: {
    request: BrowserViewViewportChangedPayload;
    response: void;
  };
  [PlatformChannels.BrowserViewScreenshotSurfacePrepare]: {
    request: BrowserViewScreenshotSurfacePreparePayload;
    response: void;
  };
  [PlatformChannels.BrowserViewScreenshotSurfaceReady]: {
    request: BrowserViewScreenshotSurfaceReadyPayload;
    response: void;
  };
  [PlatformChannels.BrowserViewScreenshotSurfaceRelease]: {
    request: BrowserViewScreenshotSurfaceReleasePayload;
    response: void;
  };
  [PlatformChannels.BrowserViewCloseTab]: {
    request: BrowserViewCloseTabNotification;
    response: void;
  };
  [PlatformChannels.BrowserViewSuspend]: {
    request: BrowserViewResidencyTransitionPayload;
    response: void;
  };
  [PlatformChannels.BrowserViewRestore]: {
    request: BrowserViewResidencyTransitionPayload;
    response: void;
  };
  [PlatformChannels.CanOpenCommunity]: {
    request: Locale;
    response: boolean;
  };
  [PlatformChannels.OpenInFileManager]: {
    request: string;
    response: { success: boolean; error?: string };
  };
  [PlatformChannels.OpenExternalFile]: {
    request: string;
    response: { success: boolean; error?: string };
  };
  [PlatformChannels.OpenCuaPermissionOnboarding]: {
    request: OpenCuaPermissionOnboardingOptions | undefined;
    response: CuaAccessibilitySettingsResult;
  };
  [PlatformChannels.PrepareCuaHelperPermissionDrag]: {
    request: undefined;
    response: PrepareCuaHelperPermissionDragResult;
  };
  // One-way send (not invoke): dragstart must be initiated synchronously and cannot wait for the round trip of invoke.
  [PlatformChannels.StartCuaHelperPermissionDrag]: {
    request: undefined;
    response: void;
  };
  [PlatformChannels.NotifyCuaHelperPermissionDragEnded]: {
    request: undefined;
    response: void;
  };
  [PlatformChannels.CancelCuaPermissionOnboarding]: {
    request: { operationId: string };
    response: void;
  };
  [PlatformChannels.OAuthRegisterState]: {
    request: OAuthStateRegistration;
    response: void;
  };
  [PlatformChannels.OAuthCallback]: {
    request: string;
    response: void;
  };
  [PlatformChannels.PaymentCallback]: {
    request: string;
    response: void;
  };
  [PlatformChannels.ShareImport]: {
    request: { shareCode: string };
    response: void;
  };
  [PlatformChannels.OAuthCallbackHandled]: {
    request: void;
    response: void;
  };
  [PlatformChannels.RendererReady]: {
    request: void;
    response: void;
  };
  [PlatformChannels.SyncTelemetryContext]: {
    request: TelemetryRendererContext;
    response: void;
  };
  [PlatformChannels.ReportTelemetryEvent]: {
    request: RendererTelemetryEventPayload;
    response: void;
  };
  [PlatformChannels.ReportArmsCustomEvent]: {
    request: ArmsCustomEventPayload;
    response: void;
  };
  [PlatformChannels.GetRendererActionTraceConfig]: {
    request: void;
    response: RendererActionTraceConfigV1;
  };
  [PlatformChannels.RendererActionTraceConfigChanged]: {
    request: RendererActionTraceConfigV1;
    response: void;
  };
  [PlatformChannels.ReportRendererActionTraceBatch]: {
    request: RendererActionTraceBatchV1;
    response: void;
  };
  // One-way send (not invoke): 60 seconds of bypass telemetry samples, renderer does not wait for main receipt.
  [PlatformChannels.ReportRendererHeapSample]: {
    request: RendererHeapSample;
    response: void;
  };
  [PlatformChannels.ReadFinalArmsCustomEventsE2E]: {
    request: void;
    response: FinalArmsCustomEventE2EEntry[];
  };
  [PlatformChannels.ClearFinalArmsCustomEventsE2E]: {
    request: void;
    response: void;
  };
  [PlatformChannels.ConfigureFinalArmsCustomEventsE2E]: {
    request: ConfigureFinalArmsCustomEventE2ERequest;
    response: void;
  };
  [PlatformChannels.ShowTaskNotification]: {
    request: TaskNotificationPayload;
    response: void;
  };
  [PlatformChannels.TaskNotificationSound]: {
    request: void;
    response: void;
  };
  [PlatformChannels.TaskNotificationClick]: {
    request: string;
    response: void;
  };
  [PlatformChannels.ShowExtensionNotification]: {
    request: ExtensionNotificationPayload;
    response: NotificationsShowResult;
  };
  [PlatformChannels.ExtensionNotificationClick]: {
    request: ExtensionNotificationClick;
    response: void;
  };
  [PlatformChannels.WindowFullscreenChanged]: {
    request: boolean;
    response: void;
  };
  [PlatformChannels.GetWindowFullscreen]: {
    request: void;
    response: boolean;
  };
  [PlatformChannels.GetDesktopWindowChromeState]: {
    request: void;
    response: DesktopWindowChromeState;
  };
  [PlatformChannels.DesktopWindowChromeStateChanged]: {
    request: DesktopWindowChromeState;
    response: void;
  };
  [PlatformChannels.WindowControlsOverlayChanged]: {
    request: WindowControlsOverlayMetrics;
    response: void;
  };
  [PlatformChannels.WindowControlsOverlayReady]: {
    request: WindowControlsOverlayReadyPayload;
    response: void;
  };
  [PlatformChannels.ExportLogs]: {
    request: void;
    response: { success: boolean; path?: string; error?: string };
  };
  [PlatformChannels.CaptureWindowScreenshot]: {
    request: void;
    response: {
      dataBase64: string;
      filename: string;
      contentType: string;
      size: number;
    } | null;
  };
  // CDP-on-guest pivot: renderer `<webview>` reports guest webContentsId → main attach.
  [PlatformChannels.BrowserViewAttachGuest]: {
    request: {
      key: string;
      webContentsId: number;
      active?: boolean;
      workspaceKey?: string;
      remoteSessionId?: string;
      sessionId?: string;
      residencyGeneration?: number;
    };
    response: void;
  };
  [PlatformChannels.BrowserViewDetachGuest]: {
    request: { key: string; webContentsId: number };
    response: boolean;
  };
  [PlatformChannels.BrowserViewCloseTabFromRenderer]: {
    request: BrowserViewCloseTabRequest;
    response: void;
  };
  [PlatformChannels.BrowserViewReportResidency]: {
    request: BrowserViewResidencyReportPayload;
    response: void;
  };
  [PlatformChannels.BrowserViewPromoteDraftTabs]: {
    request: BrowserViewPromoteDraftTabsRequest;
    response: string[];
  };
  [PlatformChannels.BrowserViewSuspendReady]: {
    request: { tabId: string; generation: number };
    response: void;
  };
  [PlatformChannels.BrowserViewEnsureResident]: {
    request: BrowserViewCloseTabRequest;
    response: void;
  };
  [PlatformChannels.BrowserViewRestoreTabs]: {
    request: BrowserViewRestoreTabsRequest;
    response: BrowserViewRestoredTabShell[];
  };
  [PlatformChannels.BrowserViewUpdateViewport]: {
    request: { tabId: string; viewport: BrowserViewportSize | null };
    response: void;
  };
  [PlatformChannels.EmbeddedBrowserJavaScriptDialog]: {
    request: {
      type: "alert" | "confirm";
      message: string;
    };
    response: {
      handled: boolean;
      value?: boolean;
    };
  };
  [PlatformChannels.UpdateReady]: {
    request: string;
    response: void;
  };
  [PlatformChannels.UpdateCheckResult]: {
    request: UpdateCheckResultPayload;
    response: void;
  };
  [PlatformChannels.UpdateStateChanged]: {
    request: UpdateStatePayload;
    response: void;
  };
  [PlatformChannels.GetUpdateState]: {
    request: void;
    response: UpdateStatePayload;
  };
  [PlatformChannels.DownloadUpdate]: {
    request: void;
    response: void;
  };
  [PlatformChannels.CancelUpdateDownload]: {
    request: void;
    response: void;
  };
  [PlatformChannels.OpenUpdateStatusWindow]: {
    request: void;
    response: void;
  };
  [PlatformChannels.GetAutoUpdatePreferences]: {
    request: void;
    response: {
      autoDownloadAndInstallUpdates: boolean;
    };
  };
  [PlatformChannels.SetAutoDownloadAndInstallUpdates]: {
    request: boolean;
    response: void;
  };
  [PlatformChannels.SettingsChanged]: {
    request: void;
    response: void;
  };
  [PlatformChannels.ApplicationLocaleChanged]: {
    request: Locale;
    response: void;
  };
  [PlatformChannels.GetSystemLocale]: {
    request: void;
    response: Locale;
  };
  [PlatformChannels.GetDesktopSessionActivity]: {
    request: void;
    response: {
      runningAgentSessionCount: number;
    };
  };
  [PlatformChannels.GetDesktopZoomLevel]: {
    request: void;
    response: DesktopZoomState;
  };
  [PlatformChannels.DesktopZoomLevelChanged]: {
    request: DesktopZoomState;
    response: void;
  };
  [PlatformChannels.PostUpdateReleaseNotes]: {
    request: PostUpdateReleaseNotesPayload;
    response: void;
  };
  [PlatformChannels.AcknowledgePostUpdateReleaseNotes]: {
    request: string;
    response: void;
  };
  [PlatformChannels.SkipUpdateVersion]: {
    request: string;
    response: void;
  };
  [PlatformChannels.QuitAndInstallUpdate]: {
    request: void;
    response: void;
  };
  [PlatformChannels.GetInstalledEditors]: {
    request: string | undefined;
    response: EditorInfo[];
  };
  [PlatformChannels.GetFileApplications]: {
    request: FileApplicationTarget;
    response: FileApplicationInfo[];
  };
  [PlatformChannels.OpenFileWithApplication]: {
    request: { applicationId: string; target: FileApplicationTarget };
    response: { success: boolean; error?: string };
  };
  [PlatformChannels.GetApplicationIcon]: {
    request: string | import("./platform.js").ApplicationIconRequest;
    response: import("./platform.js").ApplicationIconInfo | null;
  };
  [PlatformChannels.OpenInEditor]: {
    request: { editorId: string; path: string; options?: OpenInEditorOptions };
    response: { success: boolean; error?: string };
  };
  [PlatformChannels.CloseActiveContextRequest]: {
    request: void;
    response: void;
  };
  [PlatformChannels.ExecuteDesktopCommand]: {
    request: DesktopCommandId;
    // The return value goes directly to the return of the main process handler (GetCuaOsSupport returns CuaOsSupport),
    // Aligned with the Promise<unknown> of IPlatformService.executeDesktopCommand on the renderer side.
    response: unknown;
  };
  [PlatformChannels.SetApplicationLocale]: {
    request: Locale;
    response: void;
  };
  [PlatformChannels.SetReplyLanguage]: {
    request: string;
    response: void;
  };
  [PlatformChannels.SetTitleBarTheme]: {
    request: DesktopTitleBarTheme;
    response: void;
  };
}
