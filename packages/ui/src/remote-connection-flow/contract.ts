import type {
  RemoteConnectionFeedbackOptions,
  RemoteConnectionOpenPreference,
} from "@/app-shell/types.js";
export { requestRemoteProjectConnection } from "@/remote-connection-flow/requestRemoteProjectConnection.js";
import { type RemoteTarget, type RemoteWorkspaceSessionEntry } from "@pixcode/shared";

export interface RemoteConnectionFlowOptions {
  /** New explicit entry; card restore does not change this flag. */
  openIntentId?: number;
  completion?: RemoteConnectionOpenPreference["completion"];
  /** Device management connection is successful; navigation is handled by the initiating portal and no project is created. */
  onDeviceConnected?: (
    sourceServerId: string | undefined,
    canDeliver?: () => boolean,
  ) => void | Promise<void>;
  /** This will only be triggered if the user explicitly cancels it; it will not be triggered if it is successfully closed or closed in the background. */
  onCancelled?: (background?: boolean) => void;
  initialFailure?: RemoteConnectionOpenPreference["initialFailure"];
  onConnect: (
    options: RemoteTarget,
    requestId?: string,
    context?: { confirmSourceServerInstall?: boolean },
    feedback?: RemoteConnectionFeedbackOptions,
  ) => Promise<string>;
  /** The project wizard takes over directory selection after the connection is complete and does not prepare the session. */
  onConnectionReady?: (sessionId: string) => Promise<void>;
  onSelectProject: (
    sessionId: string,
    path: string,
    localWorkspacePath?: string,
    workspacePurpose?: "project" | "conversation",
  ) => Promise<void>;
  onCancelSession: (sessionId: string) => Promise<void>;
  localWorkspacePath?: string;
  open?: boolean;
  onOpenChange?: (open: boolean) => void;
  isWindowsDesktop?: boolean;
  remoteWorkspaceSessions?: RemoteWorkspaceSessionEntry[];
  onFlowActiveChange?: (active: boolean) => void;
  onFlowRequestIdChange?: (requestId: string | null) => void;
  onFlowTargetChange?: (target: RemoteTarget | null) => void;
  preferredKind?: RemoteTarget["kind"];
  preferredWslDistro?: string;
  preferredSourceServerId?: string;
  preferredProfileId?: string;
  preferredDirectoryPath?: string;
  preferredTarget?: RemoteTarget;
  /** After the user changes the line selection or creates a new connection, release Root's recovery mutex for the original project. */
  onProjectIntentCleared?: () => void;
}

export interface RemoteConnectionCompletionIntent {
  preferredDirectoryPath?: string;
  options?: {
    directToDirectory?: boolean;
    localWorkspacePath?: string;
    announceReusedConnection?: boolean;
  };
}

export function normalizeRemoteConnectionOptions({
  openIntentId,
  completion,
  onDeviceConnected,
  onCancelled,
  onConnect,
  onConnectionReady,
  onSelectProject,
  onCancelSession,
  localWorkspacePath,
  open: controlledOpen,
  onOpenChange,
  isWindowsDesktop = false,
  remoteWorkspaceSessions = [],
  onFlowActiveChange,
  onFlowRequestIdChange,
  onFlowTargetChange,
  preferredKind,
  preferredWslDistro,
  preferredSourceServerId,
  preferredProfileId,
  preferredDirectoryPath,
  preferredTarget,
  onProjectIntentCleared,
  initialFailure,
}: RemoteConnectionFlowOptions) {
  return {
    openIntentId,
    completion,
    onDeviceConnected,
    onCancelled,
    onConnect,
    onConnectionReady,
    onSelectProject,
    onCancelSession,
    localWorkspacePath,
    controlledOpen,
    onOpenChange,
    isWindowsDesktop,
    remoteWorkspaceSessions,
    onFlowActiveChange,
    onFlowRequestIdChange,
    onFlowTargetChange,
    preferredKind,
    preferredWslDistro,
    preferredSourceServerId,
    preferredProfileId,
    preferredDirectoryPath,
    preferredTarget,
    onProjectIntentCleared,
    initialFailure,
  };
}
export type RemoteConnectionOptions = ReturnType<typeof normalizeRemoteConnectionOptions>;

/** Read-only UI projection of the same Root flow; contains no credentials and does not save connection facts. */
export interface RemoteConnectionProgress {
  operationId: string;
  view: import("@/RemoteConnectionWizardChrome.js").RemoteWizardStep;
  cancelled: boolean;
  target: RemoteTarget | null;
  sourceServerId?: string;
  profileId?: string;
  name?: string;
  logs: import("@/hooks/useRemoteConnectionLogs.js").RemoteConnectionLogEntry[];
  /** The project directory to be opened for this connection; if there is a value, there is an additional step of "Open project directory", which is consistent with the connection screen. */
  workspacePath?: string;
  error: string;
  reason: string;
  waiting: boolean;
  ready: boolean;
  onResume(): void;
  onCancel(): void;
}
