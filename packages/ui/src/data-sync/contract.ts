import type {
  IDeviceSyncStateService,
  IServiceAccessor,
  ProviderSettingsView,
} from "@pixcode/services";
import type {
  DataSyncWorkspaceMapping,
  DeviceSyncResult,
  ProviderProvisioningLaneStatus,
  RemoteTarget,
  SourceServerWorkspaceHistoryEntry,
} from "@pixcode/shared";
import type { WorkspaceTabState } from "@/store/tabStore.js";

/** Currently connected data synchronization categories; new categories are added here after registering the adapter in categories.ts. */
export type DataSyncCategoryId = "skills" | "plugins" | "subagents" | "mcp" | "commands" | "hooks";

/** Device presentation information shared with the device row at the top of the popup window (from Source Server management snapshot). */
export interface DataSyncDeviceSummary {
  sourceServerId: string;
  name: string;
  /** "Transfer method · Destination address", such as `SSH · dev@host:22`. */
  description: string;
  /** Transmission method, remote_kind used for plug-in synchronization and buried points; taken from the same display input as description. */
  remoteKind?: RemoteTarget["kind"];
}

export interface DataSyncDialogProps {
  open: boolean;
  /** Minimize only hides the modal content and retains the push owner. */
  minimized?: boolean;
  onMinimizedChange?(minimized: boolean): void;
  device: DataSyncDeviceSummary;
  /** Whether the device is online in the management snapshot; when offline, the pop-up window is not closed, and the operation is only disabled. */
  online: boolean;
  /** Native base services (source). */
  sourceServices: IServiceAccessor | undefined;
  /** equipment source-settings attachment services(target); Replacement means new generation. */
  targetServices: IServiceAccessor | undefined;
  workspaceHistory?: readonly SourceServerWorkspaceHistoryEntry[];
  /** The category positioned when opening; does not stop at the overview. The old entry is passed in as selected. */
  initialCategory?: DataSyncCategoryId;
  /**
   * The entry with the project context (connection wizard, header, sidebar project menu) is passed in; MCP comparison and push will rewrite the workspace accordingly.
   * The settings page entry is not passed, only home is rewritten.
   */
  workspace?: DataSyncWorkspaceMapping;
  /** Refresh the running status of open projects on the device (skill list, draft session) after pushing. */
  workspaceTabs?: readonly WorkspaceTabState[];
  onOpenChange(open: boolean): void;
  /** Called after each push (single category or all push), the caller writes the device synchronization status. */
  onPushFinished(result: DeviceSyncResult): void | Promise<void>;
}

/** The intention of synchronizing the entry in the window; when there is a pop-up window, restore the instance without replacing its device. */
export interface DataSyncDialogRequest {
  sourceServerId: string;
  category?: DataSyncCategoryId;
  workspace?: DataSyncWorkspaceMapping;
  workspaceHistory?: readonly SourceServerWorkspaceHistoryEntry[];
}

export type {
  DataSyncWorkspaceMapping,
  DeviceSyncResult,
  IDeviceSyncStateService,
  IServiceAccessor,
};
export type { ProviderProvisioningLaneStatus, ProviderSettingsView };
