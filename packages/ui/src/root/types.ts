import type {
  IPlatformService,
  UserInfo,
  WebRemoteControlMobileNavigationIntent,
  WebRemoteControlMobileTaskView,
  WebRemoteControlTaskTarget,
  WebRemoteControlWorkspaceListResult,
  WebRemoteControlWorkspaceSwitchOptions,
} from "@pixcode/shared";
import type { IServiceAccessor } from "@pixcode/services";
import type { ReactNode } from "react";
import type { CreateTaskOptions, CreateTaskRequest } from "@/app-shell/types.js";
import type { SettingsShareTaskTarget } from "@/conversation-share-interaction/SettingsShareManagement.js";

export type WebRemoteControlTerminalTransportState =
  | "idle"
  | "connecting"
  | "authenticating"
  | "waiting"
  | "paired"
  | "reconnecting"
  | "suspended"
  | "kicked"
  | "error";

export interface WebRemoteControlWorkspaceSwitcherApi {
  /** Account-level device navigation is injected through the Web portal and is not accessed through workspace bridge/RPC. */
  deviceNavigation?: {
    deviceName?: string;
    /** Target computer platform (darwin/win32/linux), from the device record remembered by this machine, only used to display icons. */
    devicePlatform?: string;
    chooseOtherDevice(): void;
  };
  listWorkspaces(): Promise<WebRemoteControlWorkspaceListResult>;
  openProjectDraft?(request: CreateTaskOptions): Promise<void>;
  onWorkspaceListUpdated?(
    listener: (result: WebRemoteControlWorkspaceListResult) => void,
  ): () => void;
  switchWorkspace(
    workspaceKey: string,
    options?: WebRemoteControlWorkspaceSwitchOptions,
  ): Promise<void>;
  /** The sidebar of the mobile project confirms that the user has viewed the unread tasks in the current bridge; the desktop task selection link is not used. */
  markTaskRead?(task: WebRemoteControlTaskTarget): Promise<void>;
  updateMobileViewState?(workspaceKey: string, taskId?: string): Promise<void>;
  /** Only the tasks actually displayed on the front desk are reported; Web/Main is responsible for intergenerational connection and bridge verification. */
  updateMobileTaskView?(view: WebRemoteControlMobileTaskView | null): Promise<void>;
  reconnectWorkspace?(workspaceKey: string): Promise<void>;
  startDraft?(
    workspaceKey: string,
    options?: { mobileNavigationIntent?: WebRemoteControlMobileNavigationIntent },
  ): Promise<void>;
}

export interface RootProps {
  services: IServiceAccessor;
  platform: IPlatformService;
  /** If passed in from the main process, skip the project selection page */
  initialWorkspaceAbsPath?: string;
  /** app-owned workspace display category; default is real project. */
  initialWorkspacePurpose?: import("@pixcode/shared").WorkspacePurpose;
  /** The exact active local workspace is not available when the desktop is started; it is only used for this renderer life cycle. */
  unavailableWorkspacePath?: string;
  /** The identity isolation key of the initial workspace, the remote workspace needs to be transparently transmitted */
  initialWorkspaceIdentity?: string;
  /** The task to be opened initially is transparently transmitted when entering from the global task list */
  initialTaskId?: string;
  /** After the mobile catalog admission is completed, receive projects and input drafts before prewarm. */
  initialTaskDraft?: CreateTaskOptions;
  /** The stable identity of the connection target of this client, cross-device switching on mobile phones must isolate Draft and Recent. */
  composerClientNamespace?: string;
  terminalOwnerId?: string;
  /** Electron renderer passes true to enable self-drawn title bar */
  isDesktop?: boolean;
  /** macOS desktop needs to reserve a safe area for the traffic light button */
  isMacDesktop?: boolean;
  /** Windows desktop needs to display more accurate Explorer copy */
  isWindowsDesktop?: boolean;
  /** Whether to restore the last closed tab, true for the first window, false for the new window */
  restoreSession?: boolean;
  /** Whether to allow access to local settings service, remote window false */
  supportsSettings?: boolean;
  /** Whether to allow switching/opening new workspaces in the current shell */
  allowOpenWorkspace?: boolean;
  /** Whether to give priority to using the server directory browser, Web normal mode cannot rely on the system directory selection box */
  preferDirectoryBrowser?: boolean;
  /** Whether to support the Electron embedded browser side pane, which is only supported on the desktop by default */
  supportsEmbeddedBrowser?: boolean;
  /** Whether to enable remote workspace capability, Web normal mode only supports local server workspace at first */
  allowRemoteWorkspace?: boolean;
  /** Open workspace switching entrance in Web remote control mode */
  webRemoteControlWorkspaceSwitcher?: WebRemoteControlWorkspaceSwitcherApi;
  /** Web remote control cross-workspace single mobile end point after clicking the task */
  initialSidebarFileTreeOpen?: boolean;
  initialWebRemoteControlMobileNavigationIntent?: WebRemoteControlMobileNavigationIntent;
  /** Web remote control mobile terminal relay terminal transport status, used for lightweight recovery prompts after entering the page */
  webRemoteControlTerminalTransportState?: WebRemoteControlTerminalTransportState;
  /** The entry loading that continues to be displayed before the initial workspace of the mobile web remote control is injected, and is not used on the desktop. */
  initialWorkspaceLoadingFallback?: ReactNode;
  /** Web remote control entry capability switch; enabled only in development by default */
  webRemoteControlFeatureEnabled?: boolean;
  /** Assistant code-comment card grayscale; turned off by default, retains the original directive when turned off. */
  assistantCodeCommentCardsEnabled?: boolean;
}

export interface WorkspaceSettingsLayerProps {
  workspaceScopedServices?: IServiceAccessor;
  isDesktop?: boolean;
  isMacDesktop?: boolean;
  isWindowsDesktop?: boolean;
  isWebRemoteControl?: boolean;
  windowsWindowControlsRightPaddingPx?: number;
  captionWorkspacePath?: string | null;
  onBack?: () => void;
  /** Settings page sharing management "Jump Conversation"; uses the same navigation entrance as the Root layer SettingsPage. */
  onOpenTask?: (target: SettingsShareTaskTarget) => void;
  onCreateTask?: (request?: CreateTaskRequest) => void;
  onOpenWorkspace?: () => void;
  onOpenRemoteWorkspace?: () => void;
  allowOpenWorkspace?: RootProps["allowOpenWorkspace"];
  onLogin?: () => void;
  onLogout?: () => void;
  user?: UserInfo | null;
}
