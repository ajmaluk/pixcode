import type {
  PreinstalledToolsState,
  PreinstalledToolsCommand,
} from "@pixcode/shared/preinstalled-tools";
/* eslint-disable max-lines -- Cross-end platform contract centrally declares renderer capabilities; OAuth and browser lifecycle must maintain desktop/web type contracts. This MR does not split platform boundaries. */
import type {
  DockerConnectOptions,
  RemoteTarget,
  SSHConnectOptions,
  WSLConnectOptions,
} from "./remoteTarget.js";
import type { PluginSandboxPlatformPort } from "./mcp-apps/contract.js";
import type {
  LoadCliMcpFromUserDirectoryRequest,
  LoadCliMcpFromUserDirectoryResult,
  MigrateLegacyCommonMcpRequest,
  MigrateLegacyCommonMcpResult,
  SaveCliMcpToUserDirectoryRequest,
} from "./mcp.js";
import type { OAuthStateRegistration } from "./oauth.js";
import type { GitHubConnectionStatus } from "./github-connection.js";
import type { GitLabConnectionStatus } from "./gitlab-connection.js";
import type {
  WebRemoteControlAuthStateChange,
  WebRemoteControlContext,
  WebRemoteControlReconnectWorkspaceResult,
  WebRemoteControlStartOperationResult,
  WebRemoteControlStatus,
  WebRemoteControlReconnectWorkspaceRequest,
  WebRemoteControlWorkspaceTarget,
} from "./web-remote-control.js";
import type {
  WebRemoteControlRendererActionRequest,
  WebRemoteControlRendererActionResult,
} from "#src/web-remote-relay/index.js";
import type { AppSettings, Locale } from "./protocol.js";
import type {
  ExtensionNotificationClick,
  ExtensionNotificationPayload,
  NotificationsShowResult,
} from "#src/extension-host/notifications.js";
import type {
  ArmsCustomEventPayload,
  RendererTelemetryEventPayload,
  TelemetryRendererContext,
} from "./telemetry.js";
import type {
  RendererActionTraceBatchV1,
  RendererActionTraceConfigV1,
} from "./rendererActionTrace.js";
import type { RendererHeapSample } from "./validation.js";
import type {
  CuaAccessibilitySettingsResult,
  OpenCuaPermissionOnboardingOptions,
  PrepareCuaHelperPermissionDragResult,
} from "./cuaAccessibilitySettings.js";
import type { BrowserViewportSize } from "./browser-use/command-metadata.js";
import type {
  PostUpdateReleaseNotesPayload,
  UpdateCheckResultPayload,
  UpdateStatePayload,
} from "./update.js";
export type {
  PostUpdateReleaseNotesPayload,
  UpdateCheckResultPayload,
  UpdateStatePayload,
} from "./update.js";

export interface AppNavigationTarget {
  workspacePath: string;
  workspaceIdentity?: string;
  taskId: string;
}
export type AppNavigationResult =
  | { status: "opened"; uiTarget?: string }
  | { status: "unavailable"; reason?: string; uiTarget?: string };
export type AppNavigationHandler = (
  target: AppNavigationTarget,
  signal: AbortSignal,
) => Promise<AppNavigationResult>;

export interface TaskNotificationPayload {
  taskId: string;
  status: "completed" | "failed" | "permission_request" | "elicitation_request" | "feedback_update";
  requestId?: string;
  title: string;
  body: string;
}

/** Main delivers a browser-use operation capable of locating the real tab to its origin renderer. */
export interface BrowserViewOperationPayload {
  workspaceKey: string;
  remoteSessionId?: string;
  sessionId: string;
  tabId: string;
  browserId: string;
  browserGeneration: number;
  /** The current model command will open, activate or change the Browser layout, and the renderer should rebuild the resize observation baseline. */
  resetsResizeBaseline?: boolean;
}

export type BrowserTabResidencyState =
  | "live-visible"
  | "live-background"
  | "suspend-pending"
  | "suspended"
  | "restoring";

/** Only used to create a residency restore guest that has not yet submitted its first navigation entry. */
export const BROWSER_VIEW_RESTORE_BOOTSTRAP_URL = "pixcode-browser-restore://pending";

/** Renderer reports the display fact of tab shell; windowId must be bound by main to trusted IPC sender. */
export interface BrowserViewResidencyReportPayload {
  tabId: string;
  workspaceKey: string;
  remoteSessionId?: string;
  sessionId: string;
  selected: boolean;
  visible: boolean;
  currentTask: boolean;
  loading: boolean;
  restoreUrl?: string | null;
  title?: string | null;
  faviconUrl?: string | null;
}

export interface BrowserViewResidencyTransitionPayload {
  tabId: string;
  workspaceKey: string;
  remoteSessionId: string | undefined;
  sessionId: string;
  browserId: string;
  browserGeneration: number;
  generation: number;
  residency: Extract<
    BrowserTabResidencyState,
    "live-visible" | "live-background" | "suspended" | "restoring"
  >;
}

export interface BrowserViewCloseTabRequest {
  tabId: string;
  workspaceKey: string;
  remoteSessionId?: string;
  sessionId: string;
}

export const BROWSER_VIEW_DRAFT_SESSION_ID = "unscoped";

export interface BrowserViewPromoteDraftTabsRequest {
  tabIds: string[];
  workspaceKey: string;
  remoteSessionId?: string;
  sessionId: string;
}

export const LOCAL_MEDIA_PREVIEW_SCHEME = "pixcode-media";
export const BROWSER_LOCAL_PREVIEW_SCHEME = "pixcode-html";

/** Only restore display/external open addresses; directory authorization and signature verification are always performed by main. */
export function browserPreviewSourceUrl(input: string): string {
  try {
    const url = new URL(input);
    if (url.protocol !== `${BROWSER_LOCAL_PREVIEW_SCHEME}:`) return input;
    const [, directory, ...segments] = url.pathname.split("/");
    const root = new URL(decodeURIComponent(directory ?? ""));
    if (root.protocol !== "file:" || root.host || !root.pathname.endsWith("/")) return input;
    const source = new URL(segments.join("/"), root);
    if (!source.href.startsWith(root.href)) return input;
    source.search = url.search;
    source.hash = url.hash;
    return source.href;
  } catch {
    return input;
  }
}

export function buildLocalMediaPreviewUrl(path: string): string {
  const url = new URL(`${LOCAL_MEDIA_PREVIEW_SCHEME}://local/preview`);
  url.searchParams.set("path", path);
  return url.toString();
}

/**
 * Main→renderer shutdown notification.
 *
 * The old payload only has tabId, and the renderer can only be found in the side pane status of the "currently active workspace";
 * When the user has switched to another workspace, the notification will be silently discarded, leaving a ghost tab in the persistent state of the original workspace that cannot be closed.
 * With the owner scope, the renderer can directly locate the side pane memory of the corresponding workspace and delete the tab.
 * The scope field can be defaulted: internal paths such as recovery-orphan only have tabId, and the renderer returns to "only the current workspace" semantics at this time.
 */
export interface BrowserViewCloseTabNotification {
  tabId: string;
  workspaceKey?: string;
  remoteSessionId?: string;
  sessionId?: string;
  reason?: "recovery-orphan";
}

/** Restore the logical shell first across reboots; the renderer must not initially mount all guests at once. */
export interface BrowserViewRestoredTabShell {
  tabId: string;
  workspaceKey: string;
  remoteSessionId?: string;
  sessionId: string;
  browserId: string;
  browserGeneration: number;
  origin: "agent" | "user";
  restoreUrl: string | null;
  title: string | null;
  faviconUrl: string | null;
  openedAt: number;
  lastSelectedAt: number | null;
}

export interface BrowserViewRestoreTabsRequest {
  workspaceKey: string;
  remoteSessionId?: string;
  sessionId?: string;
}

/** Main directs Agent viewport changes to the origin renderer of the target tab. */
export interface BrowserViewViewportChangedPayload extends BrowserViewOperationPayload {
  viewport: BrowserViewportSize | null;
}

// The old default budget of 1500ms is not enough to wait for consecutive stable frames on slow machines or background windows; main and renderer
// This default value is shared, and the actual coverage value is passed by prepare payload to prevent the deadlines at both ends from drifting again.
export const BROWSER_SCREENSHOT_SURFACE_PREPARE_TIMEOUT_MS = 3_000;

/** Snapshot/recording handshake's instantaneous requirement for renderer preview ratio; if missing, the user's current preview will be used. */
export type BrowserViewSurfaceScaleMode = "current" | "unscaled";

/** Main requests the owner renderer to prepare the background guest composition surface before taking a screenshot. */
export interface BrowserViewScreenshotSurfacePreparePayload extends BrowserViewOperationPayload {
  requestId: string;
  webContentsId: number;
  viewport: BrowserViewportSize;
  /** Natural viewport does not use guest layout compensation for metrics; retains original simulation behavior (including recording) when missing. */
  viewportMode?: "natural" | "emulated";
  /** `unscaled` only forces the real 100% surface during the lease life cycle and does not write back the user's Fit/fixed ratio. */
  surfaceScaleMode?: BrowserViewSurfaceScaleMode;
  /** Main The actual prepare timeout currently used; the renderer falls back to the shared default when the old payload is missing. */
  timeoutMs?: number;
}

/** Owner renderer confirms that the target guest's logical viewport and native preview surface ratios are stable. */
export interface BrowserViewScreenshotSurfaceReadyPayload extends BrowserViewScreenshotSurfacePreparePayload {
  surfaceScale: number;
}

/** Main notifies the owner renderer to release the temporary background screenshot synthesis surface. */
export type BrowserViewScreenshotSurfaceReleasePayload = Omit<
  BrowserViewScreenshotSurfacePreparePayload,
  "viewport" | "viewportMode" | "surfaceScaleMode" | "timeoutMs"
>;

export type BrowserGuestAttachRejectReason =
  | "not-found"
  | "destroyed"
  | "not-webview"
  | "closed"
  | "window-mismatch"
  | "workspace-mismatch"
  | "session-mismatch"
  | "remote-session-mismatch"
  | "residency-suspended"
  | "residency-generation-mismatch";

/** The binding result returned by main after Renderer reports guest; rejection can no longer be disguised as a ready timeout without return. */
export type BrowserGuestAttachResult =
  | { ok: true; guestGeneration: number }
  | { ok: false; reason: BrowserGuestAttachRejectReason; recoveryRequested: boolean };

/** Installed editor/terminal information */
export interface EditorInfo {
  /** Editor identifier (e.g. "vscode", "zed", "terminal") */
  id: string;
  /**Display name */
  name: string;
  /** Icon base64 data URL */
  iconDataUrl: string;
}

/** The system's application of the current file type registration; id is only parsed by the host and cannot be executed as a command. */
export interface FileApplicationInfo {
  id: string;
  name: string;
  iconDataUrl?: string;
  isDefault: boolean;
}

export interface FileApplicationTarget {
  path: string;
  pathKind: "file" | "directory";
  workspaceIdentity?: string;
  remoteTarget?: OpenInEditorRemoteTarget;
}

export interface ApplicationIconInfo {
  iconDataUrl: string;
}

export type ApplicationIconLocator =
  | { kind: "darwin-bundle-id"; value: string }
  | { kind: "windows-executable-path"; value: string }
  | { kind: "windows-aumid"; value: string };

export interface ApplicationIconRequest {
  locators: ApplicationIconLocator[];
}

export type OpenInEditorRemoteTarget =
  | Pick<SSHConnectOptions, "kind" | "host" | "port" | "username" | "sshConfigAlias">
  | Pick<WSLConnectOptions, "kind" | "distro" | "user">
  | Pick<DockerConnectOptions, "kind" | "container">;

export interface OpenInEditorOptions {
  remoteTarget?: OpenInEditorRemoteTarget;
  workspaceIdentity?: string;
  pathKind?: "file" | "directory";
}

export interface CreateTempTextAttachmentRequest {
  text: string;
  filename?: string;
}

export interface CreateTempTextAttachmentResult {
  filename: string;
  localPath: string;
  mimeType: "text/plain";
  sizeBytes: number;
}

/**
 * DWF product "open as file": convert the bytes of a certain version of the product into a copy on the host machine
 * (docs/dynamic-workflow/authoring.md "How the user sees them").
 *
 * ⚠ Terminology: artifact = the output of a script published to the user via `artifact.*`, not the engine's `RunSettlement.artifact`.
 */
export interface MaterializeWorkflowArtifactFileRequest {
  runId: string;
  artifactId: string;
  /** Which version does this byte belong to? Copies are divided into directories according to versions, one for each version. */
  version: number;
  /** Expected file name (including extension, the extension determines which app the system uses to open it); the host will clean it again. */
  fileName: string;
  bytes: Uint8Array;
}

export interface MaterializeWorkflowArtifactFileResult {
  /** The absolute path of the copy on the host machine. */
  localPath: string;
}

export type SaveFileRequest =
  | {
      data: ArrayBuffer;
      sourceUrl?: never;
      suggestedName: string;
    }
  | {
      data?: never;
      sourceUrl: string;
      suggestedName: string;
    };

export interface SaveFileResult {
  /** Desktop means that the file has been written; Web only means that the download has been handed over to the browser, and the final placement is not confirmed. */
  canceled?: boolean;
  error?: string;
  path?: string;
  success: boolean;
}

export interface PrintPageToPdfResult {
  success: boolean;
  /** PDF bytes; present during success */
  data?: ArrayBuffer;
  /** "print_in_progress" | "print_failed" */
  error?: string;
}

/**
 * System microphone permission check results (docs/chat/composer-voice-input.md "Microphone permissions").
 * - granted: can call getUserMedia
 * - denied: denied by the system, the user needs to go to the system settings to enable it
 * - unsupported: The system has no permission interface (Linux), determined by error in getUserMedia
 */
export type MicrophoneAccessResult = "granted" | "denied" | "unsupported";

/**
 * macOS "reauthorization" result (docs/chat/composer-voice-input.md "Permissions Guide Overlay").
 * - granted: permission has been obtained
 * - denied: After reset, the user still chooses to deny in the system pop-up box.
 * - restart-required: After reset, the current process still reads denied, and the box will not pop up until PixCode is restarted.
 * - failed: cannot be reset (non-macOS, MDM restrictions, tccutil failure), instead enabled by the system settings page
 */
export type MicrophoneAccessResetResult = "granted" | "denied" | "restart-required" | "failed";

/** privacy: system microphone privacy page; sound: system sound input device page */
export type MicrophoneSettingsTarget = "privacy" | "sound";

/** The cropping area within the guest viewport is all guest CSS px; the viewport width and height are used to convert the pixel ratio of the actual frame. */
export interface CaptureBrowserGuestPageClip {
  x: number;
  y: number;
  width: number;
  height: number;
  viewportWidth: number;
  viewportHeight: number;
}

export interface CaptureBrowserGuestPageRequest {
  /** The guest webContents id of the built-in browser `<webview>` (renderer is obtained by `getWebContentsId()`) */
  webContentsId: number;
  /** As long as there is a certain area in the viewport (select the element to take a screenshot); if not passed, the entire visible viewport will be returned */
  clip?: CaptureBrowserGuestPageClip;
}

export interface CaptureBrowserGuestPageResult {
  success: boolean;
  /** PNG bytes; present during success */
  data?: ArrayBuffer;
  /** "guest_not_found" | "guest_not_owned" | "capture_in_progress" | "capture_timeout" | "capture_failed" | "clip_out_of_view" */
  error?: string;
}

export function createOpenInEditorRemoteTarget(
  target: RemoteTarget,
): OpenInEditorRemoteTarget | undefined {
  switch (target.kind) {
    case "ssh":
      // openInEditor only needs to construct the connection ID of VS Code Remote-SSH URI,
      // Credential fields such as password/privateKeyPassphrase should not be passed through renderer/preload/main IPC.
      return {
        kind: "ssh",
        host: target.host,
        port: target.port,
        username: target.username,
        ...(target.sshConfigAlias?.trim() ? { sshConfigAlias: target.sshConfigAlias.trim() } : {}),
      };
    case "wsl": {
      const user = target.user?.trim();
      return {
        kind: "wsl",
        distro: target.distro,
        ...(user ? { user } : {}),
      };
    }
    case "docker":
      return {
        kind: "docker",
        container: target.container,
      };
    case "server":
      return undefined;
  }
}

export interface WSLDistro {
  name: string;
  isDefault: boolean;
  state: string;
  version: 1 | 2 | null;
}

export interface DockerContainerInfo {
  id: string;
  image: string;
  name: string;
  state: string;
  status: string;
}

export interface SSHConfigAliasOption {
  alias: string;
  host?: string;
  port?: number;
  username?: string;
  privateKeyPath?: string;
  source?: string;
}

export interface PixCodeStdioTapDevState {
  enabled: boolean;
  visible: boolean;
  logDir: string;
  statePath: string;
}

export type DesktopTitleBarTheme = "light" | "dark" | "system";

export interface WindowScreenshotResult {
  dataBase64: string;
  filename: string;
  contentType: string;
  size: number;
}

export type ChromeBrowserDataImportError =
  | "chrome_profile_not_found"
  | "chrome_profile_ambiguous"
  | "chrome_executable_not_found"
  | "chrome_cookie_access_denied"
  | "chrome_cookie_elevation_required"
  | "chrome_cookie_elevation_cancelled"
  | "chrome_cookie_helper_verification_failed"
  | "chrome_cookie_app_bound_decryption_failed"
  | "chrome_cookie_protection_unsupported"
  | "chrome_profile_locked"
  | "chrome_local_storage_import_failed"
  | "chrome_import_not_supported"
  | "chrome_browser_data_import_unavailable"
  | "chrome_data_import_failed"
  | "chrome_default_profile_not_found";

export interface ChromeBrowserDataImportOptions {
  /** Windows App-Bound Cookie can only trigger UAC after this explicit confirmation; it cannot be persisted as global authorization. */
  allowElevatedChromeDecryption?: boolean;
}

/** Chrome data import only returns quantity and status; Cookie/LocalStorage values ​​and decrypted material may not cross processes. */
export interface ChromeBrowserDataImportResult {
  success: boolean;
  cookies: {
    imported: number;
    skipped: number;
    failed: number;
  };
  localStorage: {
    originsImported: number;
    entriesImported: number;
    originsSkipped: number;
    originsFailed: number;
    error?: ChromeBrowserDataImportError;
  };
  /** Keep the issue actionable on partial success; must not contain Profile absolute paths or site data. */
  issues?: ChromeBrowserDataImportError[];
  error?: ChromeBrowserDataImportError;
}

export interface EmbeddedBrowserDataClearResult {
  success: boolean;
  error?: string;
}

export interface WindowControlsOverlayMetrics {
  leftPaddingPx?: number;
  rightPaddingPx?: number;
  titleBarHeightPx?: number;
}

export interface WindowControlsOverlayReadyPayload {
  zoomLevel: number;
  metrics: WindowControlsOverlayMetrics;
}

export interface DesktopZoomState {
  zoomLevel: number;
}

/**
 * Desktop "close resident tray" capability (spec: docs/desktop/linux-close-to-tray.md).
 * On Linux, it depends on whether session DBus has StatusNotifierWatcher (KDE/XFCE has it natively,
 * GNOME requires AppIndicator extension); Windows fixed supported=true; macOS/Web does not query.
 */
export interface DesktopCloseToTrayCapability {
  /** Turn off whether the resident tray is available */
  supported: boolean;
  /** Whether it is a GNOME desktop without a tray; the settings page will add an "Install AppIndicator extension" prompt accordingly. */
  gnomeLikeWithoutTray: boolean;
}

export interface DesktopWindowChromeState {
  isMaximized: boolean;
  /** Native macOS major version; null if not macOS or cannot be parsed. */
  macOSMajorVersion?: number | null;
  supportsNativeRoundedCorners: boolean;
}

export interface RemoteServiceSession {
  sessionId: string;
}

export interface RemoteConnectionRuntimeLog {
  label: string;
  requestId?: string;
  sessionId?: string;
  level: "info" | "warn" | "error";
  source: string;
  message: string;
  timestamp: string;
}

export interface RemoteSessionClosedEvent {
  sessionId: string;
  reason: "host-exit";
  exitCode: number | null;
  signal: string | null;
  error?: string;
  /** true = Source transport is still within the automatic recovery budget, and the UI must not close on final state failure. */
  recoverable?: boolean;
  recoveryAttempt?: number;
  recoveryLimit?: number;
  recoveryBudgetExhausted?: boolean;
  reasonCode?: string;
  retryable?: boolean;
}

export interface RemoteSessionReconnectedEvent {
  previousSessionId: string;
  sessionId: string;
  workspacePath: string;
  workspaceIdentity: string;
}

export interface EmbeddedBrowserOpenUrlRequest {
  url: string;
  disposition: "default" | "foreground-tab" | "background-tab" | "new-window" | "other";
  /** The browser-use tab that triggers the popup belongs to it; when the old version of the event is missing, the renderer handles it according to the current scope compatibility. */
  workspaceKey?: string;
  remoteSessionId?: string;
  sessionId?: string;
  browserId?: string;
  browserGeneration?: number;
  sourceTabId?: string;
}

export interface EmbeddedBrowserPermissionDeviceOption {
  deviceId: string;
  name?: string;
  vendorId?: number;
  productId?: number;
  serialNumber?: string;
}

export interface EmbeddedBrowserPermissionScreenOption {
  sourceId: string;
  name: string;
  /** Source type: the entire screen/window, determined by main by desktopCapturer source id prefix. */
  kind: "screen" | "window";
  thumbnailDataUrl?: string;
}

/** Main → Renderer's built-in browser permission pop-up window request; kind determines which type of pop-up window the renderer renders. */
export type EmbeddedBrowserPermissionPromptEvent =
  | {
      requestId: string;
      kind: "permission";
      origin: string;
      permission: string;
      mediaTypes?: string[];
      /** The guest webContents id that initiated the request; the renderer will only render in the home tab accordingly.
       *  Prevent requests from background tabs from being displayed in the current tab, causing mistaken approval. */
      guestWebContentsId?: number;
    }
  | {
      requestId: string;
      kind: "screen-share";
      origin: string;
      screens: EmbeddedBrowserPermissionScreenOption[];
      /** Screen sharing has no tab anchoring semantics and is always defaulted (undercover rendering). */
      guestWebContentsId?: number;
    }
  | {
      requestId: string;
      kind: "device";
      origin: string;
      /** select-hid-device / select-usb-device / select-serial-port / select-bluetooth-device */
      permission: string;
      devices: EmbeddedBrowserPermissionDeviceOption[];
      /** Guest webContents id that initiates the request (serial/Bluetooth can be obtained; hid/usb is limited by frame
       *  By default, renderer renders completely). */
      guestWebContentsId?: number;
    };

export type EmbeddedBrowserPermissionResolution =
  | { action: "allow-always" }
  | { action: "allow-session" }
  | { action: "block-always" }
  | { action: "dismiss" }
  | { action: "share-screen"; sourceId: string }
  | { action: "select-device"; deviceId: string }
  | { action: "cancel" };

export interface EmbeddedBrowserPermissionResolveRequest {
  requestId: string;
  resolution: EmbeddedBrowserPermissionResolution;
}

export type EmbeddedBrowserSitePermissionsSnapshot = Record<
  string,
  Record<string, "allow" | "deny">
>;

export interface EmbeddedBrowserSitePermissionUpdateRequest {
  origin: string;
  permission: string;
  /** "ask" means to delete the record and return to each query. */
  state: "allow" | "deny" | "ask";
}

export interface EmbeddedBrowserSitePermissionResetRequest {
  origin: string;
}

export interface ConnectRemoteRequest {
  target: RemoteTarget;
  requestId?: string;
  workspacePath?: string;
  workspaceIdentity?: string;
  connectTrigger?: import("./remoteUsageTelemetry.js").RemoteWorkspaceConnectTrigger;
  confirmSourceServerInstall?: boolean;
}

export interface CancelPendingRemoteConnectionRequest {
  requestId?: string;
}

export interface BindRemoteWorkspaceSessionContextRequest {
  remoteSessionId: string;
  workspacePath: string;
  workspaceIdentity?: string;
  workspacePurpose?: import("./workspacePurpose.js").WorkspacePurpose;
}

export interface BindRemoteWorkspaceSessionContextResult {
  sourceServerId?: string;
  remoteSessionId: string;
  workspacePath: string;
  workspaceIdentity: string;
  workspacePurpose?: import("./workspacePurpose.js").WorkspacePurpose;
  /** Desktop-specific tab replacement prompt in place; it is not a task routing identity and is ignored by the mobile replayable client. */
  previousWorkspaceIdentity?: string;
}

export type BindRemoteWorkspaceSessionContextIpcResult =
  | { success: true; result: BindRemoteWorkspaceSessionContextResult }
  | {
      success: false;
      error: string;
      reasonCode?: string;
      retryable?: boolean;
    };

/**
 * Revert the structured result of bind IPC to a success result, or an Error with code/retryable.
 * Bug reason: Error thrown by preload will lose custom attributes across contextBridge, and renderer will only have message;
 * The structured result must be returned as is by preload, and this function must be called on the renderer side.
 */
export function unwrapRemoteWorkspaceBindResult(
  result: BindRemoteWorkspaceSessionContextIpcResult,
): BindRemoteWorkspaceSessionContextResult {
  if (result.success) return result.result;
  const error = new Error(result.error) as Error & { code?: string; retryable?: boolean };
  if (result.reasonCode) error.code = result.reasonCode;
  if (result.retryable !== undefined) error.retryable = result.retryable;
  throw error;
}

export const DesktopCommandIds = {
  NewTask: "newTask",
  OpenWorkspace: "openWorkspace",
  CloseActiveContext: "closeActiveContext",
  CloseWindow: "closeWindow",
  MinimizeWindow: "minimizeWindow",
  ToggleMaximizeWindow: "toggleMaximizeWindow",
  ToggleFullScreen: "toggleFullScreen",
  ResetWindowSize: "resetWindowSize",
  ResetZoom: "resetZoom",
  ZoomIn: "zoomIn",
  ZoomOut: "zoomOut",
  ShowAbout: "showAbout",
  OpenChangelog: "openChangelog",
  CheckForUpdates: "checkForUpdates",
  RelaunchApp: "relaunchApp",
  RestartAfterCrash: "restartAfterCrash",
  OpenFeedback: "openFeedback",
  OpenCommunity: "openCommunity",
  ExportLogs: "exportLogs",
  PullMobileLogs: "pullMobileLogs",
  ToggleDevTools: "toggleDevTools",
  OpenResourceManager: "openResourceManager",
  TogglePixCodeStdioTapDevProxy: "togglePixCodeStdioTapDevProxy",
  SetPixCodeEndpointProduction: "setPixCodeEndpointProduction",
  SetPixCodeEndpointTest: "setPixCodeEndpointTest",
  SetPixCodeEndpointCustom: "setPixCodeEndpointCustom",
  ResetPixCodeEndpoint: "resetPixCodeEndpoint",
  ClearAllData: "clearAllData",
  ClearCodingPlanWebviewStorage: "clearCodingPlanWebviewStorage",
  GetCuaOsSupport: "getCuaOsSupport",
  GetMacOsCuaTccStatus: "getMacOsCuaTccStatus",
} as const;

export type DesktopCommandId = (typeof DesktopCommandIds)[keyof typeof DesktopCommandIds];

/**
 * Operating system support status of CUA Helper (macOS version threshold determination result, the main process has
 * GetCuaOsSupport is sent to renderer).
 * - supported: meets the threshold (including non-version factors, such as loose handling when parsing fails).
 * - macos-below-minimum: macOS below commitment floor (Helper LSMinimumSystemVersion 12.0),
 *   On lower versions, the Helper will be refused by LaunchServices -10825, which means that the authorization is repeatedly unresponsive.
 * - not-applicable: non-darwin platform, no macOS version threshold concept.
 */
export type CuaOsSupport =
  | { kind: "supported" }
  | { kind: "macos-below-minimum"; minimumMacOs: string; currentMacOs: string }
  | { kind: "not-applicable" };

/**
 * Platform operation interface - instead of direct access to window.pixcode
 *
 * Define operations that require the participation of the host environment (Electron main/Web server).
 * Desktop and Web each provide different implementations, and the UI layer consumes them uniformly through this interface.
 *
 * Design principle: only place operations that "must cross process boundaries and are not suitable for RPC service".
 * For example, native dialog, window life cycle control, etc.
 * Business services (files, terminals, credentials, etc.) go through the RPC channel of IServiceAccessor.
 */
export interface IPlatformService {
  getPreinstalledToolsState?(): Promise<PreinstalledToolsState>;
  executePreinstalledToolsCommand?(command: PreinstalledToolsCommand): Promise<void>;
  onPreinstalledToolsState?(callback: (state: PreinstalledToolsState) => void): () => void;
  /** Whether to support the default application and directory operations of the current client's local files; the Web does not have this capability. */
  canOpenLocalFiles?: boolean;

  /** Whether the file selection box of the current platform can return the local absolute path accessible to the agent */
  canSelectFilePath?: boolean;

  /**
   * Plugin UI sandbox platform port. Only implemented on desktop;
   * The web/mobile phone remote control is undefined, and plugin-ui will fall back to the ordinary MCP tool card accordingly.
   */
  pluginSandbox?: PluginSandboxPlatformPort;

  /** Open the system directory selection box and return the selected path or null */
  selectDirectory(): Promise<string | null>;

  /** Open the system multi-directory selection box and return the local path accessible to the Host; cancel and return an empty array, which is not provided by the Web. */
  selectDirectories?(): Promise<string[]>;

  /** Open the system file selection box and return the selected file path or null */
  selectFile(): Promise<string | null>;

  /** Open the system multi-file selection box and return the selected file path; return an empty array when canceling */
  selectFiles?(): Promise<string[]>;

  /** Desktop is written through the native save as dialog box; Web initiates download in the current browser. */
  saveFile?(payload: SaveFileRequest): Promise<SaveFileResult>;

  /**
   * Use the Chromium print engine to output the print media layout of the current webContents to PDF (vector text).
   * Page size is determined by @page CSS injected by renderer (preferCSSPageSize); only implemented by Desktop.
   */
  printPageToPdf?(): Promise<PrintPageToPdfResult>;

  /**
   * Microphone system permissions (Desktop implementation only). macOS does not ask for system authorization and pops up unexpectedly;
   * openSettings only opens the fixed system setting address, and returns false to indicate that there is no jumpable page in the current system.
   */
  microphone?: {
    ensureAccess(): Promise<MicrophoneAccessResult>;
    /** macOS: Reset PixCode's own microphone authorization record and request again; other systems return failed */
    resetAccess(): Promise<MicrophoneAccessResetResult>;
    openSettings(target: MicrophoneSettingsTarget): Promise<boolean>;
  };

  /**
   * In the main process, the currently visible viewport of the built-in browser guest is PNG. renderer side `<webview>.capturePage()`
   * It will cause the renderer to crash natively (V8 FATAL). Like Agent screenshots, the frame can only be taken by main; it is only implemented by Desktop.
   */
  captureBrowserGuestPage?(
    payload: CaptureBrowserGuestPageRequest,
  ): Promise<CaptureBrowserGuestPageResult>;

  /**
   * Resolve host-local paths from browser File objects; only Desktop preload can do this safely.
   * The web/mobile version returns null to avoid the UI layer relying on Electron's non-standard File.path.
   */
  getPathForFile?(file: unknown): string | null;

  /** Convert the Desktop local video path authorized by the Agent into a host URL that can be read by media elements. */
  createLocalMediaPreviewUrl?(path: string): string;

  /**
   * Create a text attachment file in the host ~/.pixcode temporary directory.
   * Mobile phone remote control must be written to the desktop host through shared-host/platform proxy to prevent large text from entering the prompt payload.
   */
  createTempTextAttachment?(
    payload: CreateTempTextAttachmentRequest,
  ): Promise<CreateTempTextAttachmentResult>;

  /**
   * Write the bytes of a certain version of the dwf product into a copy on the host machine (only write when the path is empty), and return its path.
   * Only Desktop implementation: Mobile phone remote control and ordinary Web terminal do not have the ability to "open files with the local App", and there is no entry or exit in its absence.
   */
  materializeWorkflowArtifactFile?(
    payload: MaterializeWorkflowArtifactFileRequest,
  ): Promise<MaterializeWorkflowArtifactFileResult>;

  /** Subscribe to the remote connection process log in the current window and return disposer */
  onRemoteConnectionLog(handler: (entry: RemoteConnectionRuntimeLog) => void): () => void;

  /** Subscribe to the remote workspace session closing event and return disposer */
  onRemoteSessionClosed(handler: (event: RemoteSessionClosedEvent) => void): () => void;

  /** Subscribe to the logical session replacement event after the Source transport automatically reconnects. */
  onRemoteSessionReconnected?(handler: (event: RemoteSessionReconnectedEvent) => void): () => void;

  /** Check whether the directory has been opened in another window; if so, activate the window and switch to the corresponding tab */
  activateOrSetWorkspace(path: string): Promise<{ activated: boolean }>;

  /** Establish a remote connection (Desktop: create a remote session in the current window; Web: HTTP API) */
  connectRemote(
    options: RemoteTarget,
    requestId?: string,
    context?: {
      workspacePath?: string;
      workspaceIdentity?: string;
      connectTrigger?: import("./remoteUsageTelemetry.js").RemoteWorkspaceConnectTrigger;
      confirmSourceServerInstall?: boolean;
    },
  ): Promise<{
    success: boolean;
    error?: string;
    reasonCode?: string;
    retryable?: boolean;
    sessionId?: string;
    /** For the online connection target that is directly reused this time, the credentials do not participate in authentication and must not be persisted. */
    reusedConnectionTarget?: RemoteTarget;
    /** The actual connection line confirmed by the Host while the installation/upgrade is waiting. */
    profileId?: string;
    /** WSL installation/upgrade is waiting to use this resolved identity; if the preview fails, the system default cannot be re-selected. */
    resolvedWslTarget?: Required<WSLConnectOptions>;
  }>;

  /** Desktop-only: Request a workspace-less configuration attachment for an online source. */
  requestSourceSettingsAttachment?(sourceServerId: string): Promise<{ attachmentId: string }>;

  /** Cancel the remote connection that has not yet been established in the current window (optional: the web platform can be ignored) */
  cancelPendingRemoteConnection?(requestId?: string): Promise<void>;

  /** Bind the canonical workspace identity to the created remote logical session. */
  bindRemoteWorkspaceSessionContext?(
    context: BindRemoteWorkspaceSessionContextRequest,
  ): Promise<BindRemoteWorkspaceSessionContextResult>;

  /** Enable Web remote control capabilities for the current workspace */
  startWebRemoteControl(
    context: WebRemoteControlContext,
  ): Promise<WebRemoteControlStartOperationResult>;

  /** Close the web remote control capability that is opened in the current window */
  stopWebRemoteControl(): Promise<void>;

  /** Query the current window Web remote control status */
  getWebRemoteControlStatus(): Promise<WebRemoteControlStatus>;

  /** Desktop-only: read the GitHub CLI connection state. Never returns a token. */
  getGitHubConnectionStatus?(): Promise<GitHubConnectionStatus>;

  /** Desktop-only: start GitHub browser authorization through the GitHub CLI. */
  connectGitHub?(): Promise<GitHubConnectionStatus>;

  /** Desktop-only: sign out of the GitHub CLI connection. */
  disconnectGitHub?(): Promise<GitHubConnectionStatus>;

  /** Desktop-only: subscribe to GitHub connection state changes. */
  onGitHubConnectionStatusChanged?(handler: (status: GitHubConnectionStatus) => void): () => void;

  /** Desktop-only: read the GitLab CLI connection state. Never returns a token. */
  getGitLabConnectionStatus?(): Promise<GitLabConnectionStatus>;

  /** Desktop-only: start GitLab browser authorization through the GitLab CLI. */
  connectGitLab?(): Promise<GitLabConnectionStatus>;

  /** Desktop-only: sign out of the GitLab CLI connection. */
  disconnectGitLab?(): Promise<GitLabConnectionStatus>;

  /** Desktop-only: subscribe to GitLab connection state changes. */
  onGitLabConnectionStatusChanged?(handler: (status: GitLabConnectionStatus) => void): () => void;

  /** Desktop OAuth session notification; main independently rereads the credentials and decides whether to restore remote control. */
  notifyWebRemoteControlAuthStateChanged?(change: WebRemoteControlAuthStateChange): void;

  /** Subscribe to the current window Web remote control status changes; it may not be implemented on old platforms, and the UI will retain the polling function */
  onWebRemoteControlStatusChanged?(handler: (status: WebRemoteControlStatus) => void): () => void;

  /** Release the remote session created in the current window */
  disposeRemoteSession(sessionId: string): Promise<void>;

  /** Check if the local Docker daemon is available */
  isDockerAvailable(): Promise<boolean>;

  /** List WSL distributions available on this machine */
  listWSLDistros(): Promise<WSLDistro[]>;

  /** List currently connectable Docker containers */
  listDockerContainers(): Promise<DockerContainerInfo[]>;

  /** List the aliases in the current machine's SSH config that can be used to quickly fill in the form */
  listSSHConfigAliases(): Promise<SSHConfigAliasOption[]>;

  /** Read the native MCP user directory configuration in the host environment; mobile phone remote control forwards it through the connected desktop host. */
  loadMcpFromUserDirectory?(
    payload?: LoadCliMcpFromUserDirectoryRequest,
  ): Promise<LoadCliMcpFromUserDirectoryResult>;

  /** Write the native MCP user directory configuration in the hosting environment; return unsupported when there is no host for ordinary web. */
  saveMcpToUserDirectory?(
    payload: SaveCliMcpToUserDirectoryRequest,
  ): Promise<{ success: boolean; error?: string }>;

  /** Migrate the old version of Common MCP configuration; only the host environment can be executed, and mobile phone remote control is forwarded through desktop attachment. */
  migrateLegacyCommonMcp?(
    payload?: MigrateLegacyCommonMcpRequest,
  ): Promise<MigrateLegacyCommonMcpResult>;

  /** Open external URL (for OAuth jump browser) */
  openExternal(url: string): void;

  /** Read the real App icon according to the system application identifier; this is not possible on non-Desktop platforms. */
  getApplicationIcon?(
    request: string | ApplicationIconRequest,
  ): Promise<ApplicationIconInfo | null>;

  /** Open the feedback portal and let the platform resolve the final address on its own */
  openFeedback(): Promise<void>;

  /** Subscribe to the event that the main process opens the built-in feedback dialog box (Desktop) */
  onOpenFeedbackDialog?(handler: () => void): () => void;

  /** Subscribe to the event that the main process opens my ticket panel (Desktop) */
  onOpenTicketsPanel?(handler: () => void): () => void;

  /** Open the user community entrance, and the platform will automatically analyze the current language corresponding channels */
  openCommunity(): Promise<void>;

  /** Query whether there is an available user community entrance in the current language */
  canOpenCommunity(locale: Locale): Promise<boolean>;

  /** Open the specified path in the system file manager */
  openInFileManager(path: string): Promise<{ success: boolean; error?: string }>;

  /** Use the system default application to open local files; ordinary web platforms return unsupported. */
  openExternalFile?(path: string): Promise<{ success: boolean; error?: string }>;

  /** Turn on full permission boot of PixCode Computer Use. Desktop only. */
  openCuaPermissionOnboarding?(
    options?: OpenCuaPermissionOnboardingOptions,
  ): Promise<CuaAccessibilitySettingsResult>;
  /** Cancel the onboarding participant initiated by this renderer with operationId. Desktop only. */
  cancelCuaPermissionOnboarding?(operationId: string): void;
  /**
   * Warm up and cache the verified Helper path + fingerprint so that subsequent dragstarts can synchronize startDrag.
   * Must be called when the drag-and-drop floating window is mounted: Electron's native drag requires synchronous calls in the dragstart event link
   * startDrag, cannot wait for asynchronous I/O such as install/verify (otherwise, the OS drag gesture window will be missed). Desktop only.
   */
  prepareCuaHelperPermissionDrag?(): Promise<PrepareCuaHelperPermissionDragResult>;
  /** Drag Helper.app from the permission pop-up window into the macOS permission list. Desktop only. */
  startCuaHelperPermissionDrag?(): void;

  /** Report OAuth state to main process for deep link routing */
  registerOAuthState(payload: OAuthStateRegistration): void;

  /**
   * Register OAuth deep link callback listener
   * @returns disposer function, only removes the current callback after calling
   */
  onOAuthCallback(callback: (url: string) => void): () => void;

  /**
   * Register payment deep link callback monitoring
   * @returns disposer function, only removes the current callback after calling
   */
  onPaymentCallback(callback: (url: string) => void): () => void;

  /** Register the `pixcode://share/import?code=...` import intent. */
  onShareImport?(callback: (payload: { shareCode: string }) => void): () => void;

  /** Notify the main process renderer that it is ready, triggering cached cold start deep link forwarding */
  notifyRendererReady(): void;

  /** Trigger the system notification corresponding to the task status, and the host environment determines whether it is actually displayed. */
  showTaskNotification(payload: TaskNotificationPayload): void;

  /**
   * Extended system notification (docs/plugins/extension-host.md §18.1 H8): Main pops up after determining the window focus and platform support.
   * Returns whether it pops up and the reason. Web and mobile phone remote control are not implemented.
   */
  showExtensionNotification?(
    payload: ExtensionNotificationPayload,
  ): Promise<NotificationsShowResult>;

  /** The user clicks on the extended notification: Main is called after the window is restored and focused, with the view to be opened. Return disposer. */
  onExtensionNotificationClick?(handler: (click: ExtensionNotificationClick) => void): () => void;

  /** Synchronize the current UI context for host startup/daily activity events; Web may not be implemented. */
  syncTelemetryContext?(context: TelemetryRendererContext): void;

  /** Unified reporting of telemetry events on the UI side through the host environment */
  reportTelemetryEvent(payload: RendererTelemetryEventPayload): Promise<void>;

  /** Report ARMS custom events through the hosting environment; the web side is currently empty. */
  reportArmsCustomEvent(payload: ArmsCustomEventPayload): Promise<void>;

  /** Read the current grayscale configuration of Desktop Renderer user operation Trace; not implemented on Web/mobile phone. */
  getRendererActionTraceConfig?(): Promise<RendererActionTraceConfigV1>;
  /** Subscribe to the Renderer user operation Trace configuration pushed by Main; not implemented on Web/mobile phones. */
  onRendererActionTraceConfigChanged?(
    callback: (config: RendererActionTraceConfigV1) => void,
  ): () => void;
  /** Renderer → Main: Send the completed ui_action batch; strict bypass, fire-and-forget. */
  reportRendererActionTraceBatch?(batch: RendererActionTraceBatchV1): void;
  reportLocalTtftBatch?(batch: import("./local-ttft/contract.js").LocalTtftBatch): void;

  /**
   * Renderer → Main: Main window renderer heap reading every 60 seconds, enter `renderer_main` role event. One-way send, fire-and-forget;
   * There is no bridge between the web client and mobile phone remote control, and it is no-op if it is not implemented.
   */
  reportRendererHeapSample?(sample: RendererHeapSample): void;

  /** Synchronize the workspace paths of all tabs in the current window to the main process (for cross-window deduplication) */
  syncWindowTabs(paths: string[]): void;

  /** Synchronize the workspace that Web remote control allows switching in the current window; Web fallback can be ignored */
  syncWebRemoteControlWorkspaces?(workspaces: WebRemoteControlWorkspaceTarget[]): void;

  /** Register the callback of the web remote control mobile terminal to request reconnection to the workspace and return the disposer */
  onWebRemoteControlReconnectWorkspace?(
    handler: (
      request: WebRemoteControlReconnectWorkspaceRequest,
    ) => Promise<WebRemoteControlReconnectWorkspaceResult>,
  ): () => void;

  /** Register callbacks for mobile phone remote control actions (pin/archive/new local project) and return disposer; Web fallback is not implemented */
  onWebRemoteControlRendererAction?(
    handler: (
      request: WebRemoteControlRendererActionRequest,
    ) => Promise<WebRemoteControlRendererActionResult>,
  ): () => void;

  /** Synchronize the number of unread tasks in the current window to the host environment for Dock/taskbar logo aggregation */
  syncWindowUnreadCount(count: number): void;
  /** The active task of the current window changes; Main only releases global PiP focus when the window is in the foreground. */
  syncActiveTaskSession(sessionId: string | null): void;

  /** Synchronization requires application settings that the main process is aware of immediately; Web fallback can be ignored */
  syncAppSettings?(patch: Partial<AppSettings>): void;

  /**
   * Query the ability to "close the resident tray"; the desktop main process returns after detection, and the Web/mobile phone remote control without bridge is not implemented.
   * The settings page uses this to determine whether the switch on Linux is grayed out.
   */
  getCloseToTrayCapability?(): Promise<DesktopCloseToTrayCapability>;

  /** The shortcut key sets the page recording status switch; desktop main temporarily removes the configurable menu accelerator accordingly, and the web can be ignored */
  setShortcutRecordingActive?(active: boolean): void;

  /** Register the main process's callback request to focus on a certain workspace tab and return the disposer */
  onFocusTab(handler: (path: string) => void): () => void;

  /** Register the main process to trigger the callback of creating a new tab and return the disposer */
  onNewTab(handler: () => void): () => void;

  /** Register the main process to request a callback to close the current context and return disposer */
  onCloseActiveContextRequest?(handler: () => void): () => void;

  /** Register the built-in browser webview's callback to request to open a new page and return disposer */
  onOpenBrowserUrl?(handler: (request: EmbeddedBrowserOpenUrlRequest) => void): () => void;
  /** Register the built-in browser web page permission pop-up request (main → renderer) and return disposer */
  onEmbeddedBrowserPermissionPrompt?(
    handler: (event: EmbeddedBrowserPermissionPromptEvent) => void,
  ): () => void;
  /** Return the user's decision on the built-in browser permission pop-up window (renderer → main) */
  resolveEmbeddedBrowserPermissionPrompt?(request: EmbeddedBrowserPermissionResolveRequest): void;
  /** Read built-in browser site permission records (settings page "Website Permissions") */
  getEmbeddedBrowserSitePermissions?(): Promise<EmbeddedBrowserSitePermissionsSnapshot>;
  /** Modify/delete a single site permission; return to the updated snapshot */
  setEmbeddedBrowserSitePermission?(
    request: EmbeddedBrowserSitePermissionUpdateRequest,
  ): Promise<EmbeddedBrowserSitePermissionsSnapshot>;
  /** Clear all site permission records */
  clearEmbeddedBrowserSitePermissions?(): Promise<EmbeddedBrowserSitePermissionsSnapshot>;
  /** Reset all permission records for a single site (delete all persistent decisions under that origin); return to the updated snapshot */
  resetEmbeddedBrowserSitePermission?(
    request: EmbeddedBrowserSitePermissionResetRequest,
  ): Promise<EmbeddedBrowserSitePermissionsSnapshot>;
  /** Register the agent and use the browser command for the first time to create the callback of the controlled view (automatically open the browser-use tab) and return to the disposer */
  onBrowserViewDownloadStarted?(
    handler: (payload: { webContentsId: number; urls: string[] }) => void,
  ): () => void;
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

  /** When browser-use hits the real tab, refresh the tab page operation status and return to disposer. */
  onBrowserViewOperation?(handler: (payload: BrowserViewOperationPayload) => void): () => void;

  /** browser visibility capability: Explicitly show/hide the current IAB browser-use pane. */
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

  /** Agent setViewportSize and renderer free size single tab synchronization event. */
  onBrowserViewViewportChanged?(
    handler: (payload: BrowserViewViewportChangedPayload) => void,
  ): () => void;

  /** Register the main callback to prepare the background guest synthesis surface before taking screenshots, and return to the disposer. */
  onBrowserViewScreenshotSurfacePrepare?(
    handler: (payload: BrowserViewScreenshotSurfacePreparePayload) => void,
  ): () => void;

  /** Register main to release the callback of the background guest synthesis surface after the screenshot is completed, and return to the disposer. */
  onBrowserViewScreenshotSurfaceRelease?(
    handler: (payload: BrowserViewScreenshotSurfaceReleasePayload) => void,
  ): () => void;

  /** Report that the target guest has stabilized the screenshot composition surface in consecutive animation frames. */
  browserViewScreenshotSurfaceReady?(payload: BrowserViewScreenshotSurfaceReadyPayload): void;

  onBrowserViewCloseTab?(handler: (payload: BrowserViewCloseTabNotification) => void): () => void;

  /** main requests renderer to uninstall guest and keep logical shell. */
  onBrowserViewSuspend?(
    handler: (payload: BrowserViewResidencyTransitionPayload) => void,
  ): () => void;

  /** main requests the renderer to remount the guest for the suspended shell. */
  onBrowserViewRestore?(
    handler: (payload: BrowserViewResidencyTransitionPayload) => void,
  ): () => void;

  /** Register the main process to trigger the callback of the new task and return the disposer */
  onNewTask(handler: () => void): () => void;

  /** Register the main process to trigger the callback of opening the workspace and return disposer */
  onOpenWorkspace(handler: () => void): () => void;

  /** Register the main process to directly open the callback of the local workspace directory through deep link and return to the disposer */
  onOpenWorkspacePath?(handler: (path: string) => void): () => void;

  /** Register window full screen status change callback, return disposer */
  onWindowFullscreenChanged(handler: (isFullscreen: boolean) => void): () => void;

  /** Read the current desktop window maximized status and the system's native rounded corner capabilities */
  getDesktopWindowChromeState?(): Promise<DesktopWindowChromeState>;

  /** Register callbacks for desktop window maximized status and system native rounded corner capability changes */
  onDesktopWindowChromeStateChanged?(
    handler: (state: DesktopWindowChromeState) => void,
  ): () => void;

  /** Synchronously read the safety margin of the current native window control area for initialization of the first screen startup state */
  getWindowControlsOverlayMetrics?(): WindowControlsOverlayMetrics | null;

  /** Register the native window control area safety margin change callback and return disposer */
  onWindowControlsOverlayChanged?(
    handler: (metrics: WindowControlsOverlayMetrics) => void,
  ): () => void;

  /** Synchronously read the current desktop window page zoom level; Web fallback can return to the default 0 */
  getDesktopZoomLevel?(): Promise<DesktopZoomState>;

  /** Register the current desktop window page zoom gear change callback and return disposer */
  onDesktopZoomLevelChanged?(handler: (state: DesktopZoomState) => void): () => void;

  /** After the registered user clicks the system notification, it jumps to the callback of the corresponding task and returns to the disposer */
  onTaskNotificationClick(handler: (taskId: string) => void): () => void;

  /** Explicit App navigation capability: only registered when the desktop navigation owner is mounted, and returns the real navigation submission result. */
  onAppControlNavigation?(handler: AppNavigationHandler): () => void;

  /** Export logs: package ~/.pixcode/v2 and external agent logs into zip and display them in the system file browser */
  exportLogs(): Promise<{ success: boolean; path?: string; error?: string }>;

  /** Capture the current window and use it for error feedback to carry live images; Web fallback can return null */
  captureWindowScreenshot?(): Promise<WindowScreenshotResult | null>;

  /** The trusted host navigates the guest hosted by itself; main is responsible for directory authorization of local HTML. */
  browserViewLoadUrl?(payload: { webContentsId: number; url: string }): Promise<void>;

  /** `<webview>` guest reports; active=true means the agent has no tabId and the command reads the currently visible page first. */
  browserViewAttachGuest?(payload: {
    key: string;
    webContentsId: number;
    active?: boolean;
    workspaceKey?: string;
    remoteSessionId?: string;
    /** Conversation ownership of human browser tab; main must remain unclaimable when missing to avoid cross-conversation leakage. */
    sessionId?: string;
    residencyGeneration?: number;
  }): Promise<BrowserGuestAttachResult>;

  /** Let main disconnect the CDP of the old guest exactly before rebuilding `<webview>`; when false, the old node must not be destroyed. */
  browserViewDetachGuest?(payload: { key: string; webContentsId: number }): Promise<boolean>;

  /** The user explicitly closes the Browser tab; uses a different IPC authority than budget suspend. */
  browserViewCloseTab?(payload: BrowserViewCloseTabRequest): Promise<void>;

  /** Report selected/visible/loading and restore metadata. */
  browserViewReportResidency?(payload: BrowserViewResidencyReportPayload): Promise<void>;

  /** Draft first release: upgrade the main owner of the draft human tab from unscoped to a new session; return the upgraded tabId. */
  browserViewPromoteDraftTabs?(payload: BrowserViewPromoteDraftTabsRequest): Promise<string[]>;

  /** The renderer has uninstalled the guest by the specified generation. */
  browserViewSuspendReady?(payload: { tabId: string; generation: number }): Promise<void>;

  /** Request main single-flight recovery when user selects suspended tab. */
  browserViewEnsureResident?(payload: BrowserViewCloseTabRequest): Promise<void>;

  /** Read persistent logical shells when workspace/task starts. */
  browserViewRestoreTabs?(
    payload: BrowserViewRestoreTabsRequest,
  ): Promise<BrowserViewRestoredTabShell[]>;

  /** Renderer writes back main in free size; null means restoring the host's natural viewport. */
  browserViewUpdateViewport?(payload: {
    tabId: string;
    viewport: BrowserViewportSize | null;
  }): Promise<void>;

  /** One-time import of Cookies and LocalStorage from auto-discovered native Chrome Profile. */
  importChromeBrowserData?(
    options?: ChromeBrowserDataImportOptions,
  ): Promise<ChromeBrowserDataImportResult>;

  /** Clean the built-in browser persistence partition; cache mode retains authentication data, and all mode clears all site data. */
  clearEmbeddedBrowserData?(mode: "cache" | "all"): Promise<EmbeddedBrowserDataClearResult>;

  /** Register the callback when the new version has been downloaded. The parameter is the new version number and returns disposer */
  onUpdateReady(callback: (version: string) => void): () => void;

  /** Register the callback for the "manual check for updates" result (used for toast feedback) and return the disposer */
  onUpdateCheckResult(callback: (payload: UpdateCheckResultPayload) => void): () => void;

  /** Register a callback that automatically updates continuous status changes and returns disposer */
  onUpdateStateChanged?(callback: (payload: UpdateStatePayload) => void): () => void;

  /** Actively read the current automatic update status to compensate for the loss of asynchronous events when the menu is opened. */
  getUpdateState?(): Promise<UpdateStatePayload>;

  /** The user confirms in the update pop-up window to start downloading the currently discovered version */
  downloadUpdate(): Promise<void>;

  /** The user cancels the currently downloading update in the update pop-up window */
  cancelUpdateDownload(): Promise<void>;

  /** Open an independent update window on the desktop; non-desktop can not be implemented and fall back to the inline pop-up window */
  openUpdateStatusWindow?(): Promise<void>;

  /** Read desktop auto-update preferences; non-desktop can return to default values */
  getAutoUpdatePreferences?(): Promise<{
    autoDownloadAndInstallUpdates: boolean;
  }>;

  /** Write "Automatically download and install updates in the future" preference; no-op for non-desktop */
  setAutoDownloadAndInstallUpdates?(enabled: boolean): Promise<void>;

  /** The user skips the currently discovered version; the main process is responsible for persistence according to the current channel */
  skipUpdateVersion(version: string): Promise<void>;

  /** Query the number of currently running sessions on the desktop side; non-desktop side can return 0 */
  getDesktopSessionActivity?(): Promise<{
    runningAgentSessionCount: number;
  }>;

  /** Development environment stdio tap proxy switch status; may not be implemented on non-desktop platforms */
  getPixCodeStdioTapDevState?(): Promise<PixCodeStdioTapDevState>;

  /** Whether it is a local development running state; use !app.isPackaged injection on the desktop side and can be omitted on the Web side. */
  isLocalDevelopmentRuntime?: boolean;

  /** Notification after settings file is updated by desktop menu command, renderer is used to refresh settings snapshot. */
  onSettingsChanged?(callback: () => void): () => void;

  /** The application language changes after parsing by the desktop main process; used when the independent lightweight window does not have settingService. */
  onApplicationLocaleChanged?(callback: (locale: Locale) => void): () => void;

  /** Host system language; the desktop side is read by the main process, and the Web side can fall back to navigator.language. */
  getSystemLocale?(): Promise<Locale>;

  /** Register the version description after the update is completed and return to disposer */
  onPostUpdateReleaseNotes(callback: (payload: PostUpdateReleaseNotesPayload) => void): () => void;

  /** Mark the current release notes as read, allowing the main process to clean up the persistent state */
  acknowledgePostUpdateReleaseNotes(version: string): Promise<void>;

  /** User confirms restarting to install updates */
  quitAndInstallUpdate(): Promise<void>;

  /** Obtain the installed editor/terminal; append the matching type of native application (including icon) when passing the file path. */
  getInstalledEditors(filePath?: string): Promise<EditorInfo[]>;

  /** System-associated applications for native files; native applications are not available in the Web/remote/ directory. */
  getFileApplications?(target: FileApplicationTarget): Promise<FileApplicationInfo[]>;

  /** After re-confirming the system association, use the application to open local files. */
  openFileWithApplication?(
    applicationId: string,
    target: FileApplicationTarget,
  ): Promise<{ success: boolean; error?: string }>;

  /** Open the path with the specified editor */
  openInEditor(
    editorId: string,
    path: string,
    options?: OpenInEditorOptions,
  ): Promise<{ success: boolean; error?: string }>;

  /** Execute desktop window-level commands (title bar menu, zoom, window control, etc.).
   *  The return value goes directly to the return of the main process handler (most commands have no return value;
   *  GetCuaOsSupport returns CuaOsSupport), so relaxed to unknown. */
  executeDesktopCommand(command: DesktopCommandId): Promise<unknown>;

  /** Synchronize the application menu language and drive the main process to rebuild the native menu */
  setApplicationLocale(locale: Locale): Promise<void>;

  /**
   * Save the Agent reply language (empty string is cleared); Main writes the disk and pushes it to each window Host.
   * Only implemented on the desktop side: Web remote control does not write local settings, and the settings page displays local prompts according to missing methods.
   */
  setReplyLanguage?(language: string): Promise<void>;

  /** Synchronize the light/dark color of the desktop title bar and drive the color matching of the native window control button */
  setTitleBarTheme(theme: DesktopTitleBarTheme): Promise<void>;

  /** Get the stable identifier of the current device
   *
   * - Desktop: SHA-256 based on userData path, always stable and unique
   * - Mobile phone (Web remote control): physical attribute fingerprint (browserPlatform | screen.width | screen.height | colorDepth),
   *   Resistant to browser/network/language/time zone changes, changes will only occur when changing mobile phones
   */
  getDeviceId(): string;
}
